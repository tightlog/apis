use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::ExportError;
use crate::series::WorkerStat;
use crate::time::iso_millis;

pub const ENDPOINT: &str = "https://api.cloudflare.com/client/v4/graphql";

pub const MAX_SCRIPTS: u32 = 200;

pub const QUERY: &str = r"query WorkerStats($accountTag: string!, $since: Time!, $until: Time!, $limit: Int!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      workersInvocationsAdaptive(limit: $limit, filter: { datetime_geq: $since, datetime_lt: $until }) {
        dimensions { scriptName }
        sum { requests errors subrequests }
        quantiles { cpuTimeP50 cpuTimeP99 }
      }
    }
  }
}";

const DETAIL_CHARS: usize = 500;

#[derive(Serialize)]
struct RequestBody<'a> {
    query: &'a str,
    variables: Variables<'a>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Variables<'a> {
    account_tag: &'a str,
    since: String,
    until: String,
    limit: u32,
}

pub fn request_body(account_tag: &str, since_ms: i64, until_ms: i64) -> Result<String, ExportError> {
    serde_json::to_string(&RequestBody {
        query: QUERY,
        variables: Variables {
            account_tag,
            since: iso_millis(since_ms),
            until: iso_millis(until_ms),
            limit: MAX_SCRIPTS,
        },
    })
    .map_err(|e| ExportError::new(format!("cloudflare graphql request: {e}")))
}

pub fn truncate(detail: &str) -> &str {
    detail
        .char_indices()
        .nth(DETAIL_CHARS)
        .map_or(detail, |(end, _)| &detail[..end])
}

pub fn is_ok(status: u16) -> bool {
    (200..300).contains(&status)
}

#[derive(Deserialize)]
struct ErrorsEnvelope {
    errors: Option<Vec<GraphQLError>>,
}

#[derive(Deserialize)]
struct GraphQLError {
    message: String,
}

#[derive(Deserialize)]
struct DataEnvelope {
    data: Data,
}

#[derive(Deserialize)]
struct Data {
    viewer: Viewer,
}

#[derive(Deserialize)]
struct Viewer {
    accounts: Vec<Account>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Account {
    workers_invocations_adaptive: Vec<Row>,
}

#[derive(Deserialize)]
struct Row {
    dimensions: Dimensions,
    sum: Sum,
    quantiles: Quantiles,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Dimensions {
    script_name: String,
}

#[derive(Deserialize)]
struct Sum {
    requests: f64,
    errors: f64,
    subrequests: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Quantiles {
    #[serde(deserialize_with = "Option::deserialize")]
    cpu_time_p50: Option<f64>,
    #[serde(deserialize_with = "Option::deserialize")]
    cpu_time_p99: Option<f64>,
}

impl From<Row> for WorkerStat {
    fn from(row: Row) -> Self {
        Self {
            script_name: row.dimensions.script_name,
            requests: row.sum.requests,
            errors: row.sum.errors,
            subrequests: row.sum.subrequests,
            cpu_time_p50: row.quantiles.cpu_time_p50,
            cpu_time_p99: row.quantiles.cpu_time_p99,
        }
    }
}

pub fn parse_response(status: u16, body: &str) -> Result<Vec<WorkerStat>, ExportError> {
    if !is_ok(status) {
        return Err(ExportError::new(format!(
            "cloudflare graphql failed: {status} {}",
            truncate(body)
        )));
    }

    let payload: Value = serde_json::from_str(body)
        .map_err(|e| ExportError::new(format!("cloudflare graphql returned invalid JSON: {e}")))?;

    let errors = ErrorsEnvelope::deserialize(&payload)
        .ok()
        .and_then(|envelope| envelope.errors)
        .unwrap_or_default();
    if !errors.is_empty() {
        let messages: Vec<String> = errors.into_iter().map(|e| e.message).collect();
        return Err(ExportError::new(format!(
            "cloudflare graphql errors: {}",
            messages.join("; ")
        )));
    }

    let envelope = DataEnvelope::deserialize(payload)
        .map_err(|e| ExportError::new(format!("cloudflare graphql returned an unexpected shape: {e}")))?;
    let account = envelope.data.viewer.accounts.into_iter().next().ok_or_else(|| {
        ExportError::new("cloudflare graphql returned no account: check CF_ACCOUNT_ID and the token scope")
    })?;

    Ok(account
        .workers_invocations_adaptive
        .into_iter()
        .map(WorkerStat::from)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(rows: &str) -> String {
        format!(r#"{{"data":{{"viewer":{{"accounts":[{{"workersInvocationsAdaptive":[{rows}]}}]}}}}}}"#)
    }

    fn message(result: Result<Vec<WorkerStat>, ExportError>) -> String {
        result.err().map(|e| e.to_string()).unwrap_or_default()
    }

    #[test]
    fn parses_graphql_rows_into_worker_stats() {
        let body = rows(
            r#"{"dimensions":{"scriptName":"tightlog-ai"},"sum":{"requests":10,"errors":1,"subrequests":2},"quantiles":{"cpuTimeP50":500,"cpuTimeP99":900.5}},
               {"dimensions":{"scriptName":"tightlog-sync"},"sum":{"requests":0,"errors":0,"subrequests":0},"quantiles":{"cpuTimeP50":null,"cpuTimeP99":null},"extra":true}"#,
        );

        assert_eq!(
            parse_response(200, &body),
            Ok(vec![
                WorkerStat {
                    script_name: "tightlog-ai".to_owned(),
                    requests: 10.0,
                    errors: 1.0,
                    subrequests: 2.0,
                    cpu_time_p50: Some(500.0),
                    cpu_time_p99: Some(900.5),
                },
                WorkerStat {
                    script_name: "tightlog-sync".to_owned(),
                    requests: 0.0,
                    errors: 0.0,
                    subrequests: 0.0,
                    cpu_time_p50: None,
                    cpu_time_p99: None,
                },
            ])
        );
    }

    #[test]
    fn returns_no_stats_for_an_account_with_no_rows() {
        assert_eq!(parse_response(200, &rows("")), Ok(vec![]));
    }

    #[test]
    fn fails_when_graphql_returns_errors() {
        let body = r#"{"data":null,"errors":[{"message":"bad token"},{"message":"no scope"}]}"#;
        assert_eq!(
            message(parse_response(200, body)),
            "cloudflare graphql errors: bad token; no scope"
        );
    }

    #[test]
    fn ignores_an_errors_field_with_the_wrong_shape() {
        let body = rows("").replacen('{', r#"{"errors":"oops","#, 1);
        assert_eq!(parse_response(200, &body), Ok(vec![]));
    }

    #[test]
    fn ignores_an_empty_errors_list() {
        let body = rows("").replacen('{', r#"{"errors":[],"#, 1);
        assert_eq!(parse_response(200, &body), Ok(vec![]));
    }

    #[test]
    fn fails_on_a_non_ok_status_with_the_detail_cut_to_500_characters() {
        let detail = "é".repeat(600);
        assert_eq!(
            message(parse_response(403, &detail)),
            format!("cloudflare graphql failed: 403 {}", "é".repeat(500))
        );
        assert_eq!(message(parse_response(199, "x")), "cloudflare graphql failed: 199 x");
        assert_eq!(message(parse_response(300, "x")), "cloudflare graphql failed: 300 x");
    }

    #[test]
    fn fails_when_graphql_returns_no_account_so_the_exporter_does_not_report_up() {
        let body = r#"{"data":{"viewer":{"accounts":[]}}}"#;
        assert!(message(parse_response(200, body)).contains("no account"));
    }

    #[test]
    fn fails_when_a_row_has_the_wrong_shape() {
        let body = rows(r#"{"dimensions":{"scriptName":"tightlog-ai"},"sum":{}}"#);
        assert!(message(parse_response(200, &body)).contains("unexpected shape"));
    }

    #[test]
    fn fails_when_a_quantile_is_missing_rather_than_null() {
        let body = rows(
            r#"{"dimensions":{"scriptName":"a"},"sum":{"requests":1,"errors":0,"subrequests":0},"quantiles":{"cpuTimeP50":1}}"#,
        );
        assert!(message(parse_response(200, &body)).contains("cpuTimeP99"));
    }

    #[test]
    fn fails_on_a_body_that_is_not_json() {
        assert!(message(parse_response(200, "<html>")).contains("invalid JSON"));
    }
}
