use std::collections::BTreeMap;

use crate::error::ExportError;
use crate::graphql::{self, parse_response, request_body, truncate};
use crate::remote_write::{self, check_response};
use crate::series::{TimeSeries, WorkerStat, build_series};

pub const EXPORT_WINDOW_MS: i64 = 5 * 60 * 1000;

pub const ATTEMPTS: u32 = 3;

pub const RETRY_DELAY_MS: u64 = 1_000;

const LAG_MS: i64 = 120_000;

pub struct Config {
    pub account_id: String,
    pub api_token: String,
    pub prom_url: String,
    pub prom_user: String,
    pub prom_token: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Body {
    Json(String),
    Protobuf(Vec<u8>),
}

pub struct Reply {
    pub status: u16,
    pub text: String,
}

#[expect(
    async_fn_in_trait,
    reason = "a Worker runs on one thread, so the future does not need Send"
)]
pub trait Transport {
    async fn post(
        &self,
        what: &str,
        url: &str,
        headers: &[(&'static str, String)],
        body: &Body,
    ) -> Result<Reply, ExportError>;

    async fn sleep(&self, ms: u64);
}

fn is_transient(status: u16) -> bool {
    status == 429 || (500..600).contains(&status)
}

fn retry_delay_ms(attempt: u32) -> u64 {
    RETRY_DELAY_MS << (attempt - 1)
}

async fn post_with_retries(
    transport: &impl Transport,
    what: &str,
    url: &str,
    headers: &[(&'static str, String)],
    body: &Body,
) -> Result<Reply, ExportError> {
    let mut attempt = 1;
    loop {
        let outcome = match transport.post(what, url, headers, body).await {
            Ok(reply) if is_transient(reply.status) => Err(ExportError::new(format!(
                "{what} failed: {} {}",
                reply.status,
                truncate(&reply.text)
            ))),
            outcome => outcome,
        };
        match outcome {
            Ok(reply) => return Ok(reply),
            Err(error) if attempt == ATTEMPTS => {
                return Err(ExportError::new(format!("{error} ({attempt} attempts)")));
            }
            Err(_) => {
                transport.sleep(retry_delay_ms(attempt)).await;
                attempt += 1;
            }
        }
    }
}

pub fn window_end_ms(scheduled_ms: i64) -> i64 {
    scheduled_ms - LAG_MS
}

pub fn export_series(stats: &[WorkerStat], scheduled_ms: i64) -> Vec<TimeSeries> {
    let mut series = build_series(stats, window_end_ms(scheduled_ms));
    #[expect(
        clippy::cast_precision_loss,
        reason = "the script count is at most graphql::MAX_SCRIPTS"
    )]
    let scripts = stats.len() as f64;
    series.push(TimeSeries::gauge(
        "cloudflare_metrics_exporter_up",
        BTreeMap::new(),
        1.0,
        scheduled_ms,
    ));
    series.push(TimeSeries::gauge(
        "cloudflare_metrics_exporter_scripts",
        BTreeMap::new(),
        scripts,
        scheduled_ms,
    ));
    series
}

pub async fn run_export(scheduled_ms: i64, config: &Config, transport: &impl Transport) -> Result<(), ExportError> {
    let until_ms = window_end_ms(scheduled_ms);
    let query = request_body(&config.account_id, until_ms - EXPORT_WINDOW_MS, until_ms)?;
    let headers = [
        ("Authorization", format!("Bearer {}", config.api_token)),
        ("Content-Type", "application/json".to_owned()),
    ];
    let reply = post_with_retries(
        transport,
        "cloudflare graphql",
        graphql::ENDPOINT,
        &headers,
        &Body::Json(query),
    )
    .await?;
    let stats = parse_response(reply.status, &reply.text)?;

    let body = remote_write::body(&export_series(&stats, scheduled_ms))?;
    let headers = remote_write::headers(&config.prom_user, &config.prom_token);
    let reply = post_with_retries(
        transport,
        "remote_write",
        &config.prom_url,
        &headers,
        &Body::Protobuf(body),
    )
    .await?;
    check_response(reply.status, &reply.text)
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;
    use std::collections::VecDeque;
    use std::fmt::Write;
    use std::future::ready;
    use std::pin::pin;
    use std::task::{Context, Poll, Waker};

    use super::*;

    struct Call {
        what: String,
        url: String,
        headers: Vec<(&'static str, String)>,
        body: Body,
    }

    struct FakeTransport {
        replies: RefCell<VecDeque<Result<Reply, ExportError>>>,
        calls: RefCell<Vec<Call>>,
        sleeps: RefCell<Vec<u64>>,
    }

    impl FakeTransport {
        fn new(replies: Vec<Result<Reply, ExportError>>) -> Self {
            Self {
                replies: RefCell::new(replies.into()),
                calls: RefCell::new(Vec::new()),
                sleeps: RefCell::new(Vec::new()),
            }
        }

        fn whats(&self) -> Vec<String> {
            self.calls.borrow().iter().map(|call| call.what.clone()).collect()
        }
    }

    impl Transport for FakeTransport {
        fn post(
            &self,
            what: &str,
            url: &str,
            headers: &[(&'static str, String)],
            body: &Body,
        ) -> impl Future<Output = Result<Reply, ExportError>> {
            self.calls.borrow_mut().push(Call {
                what: what.to_owned(),
                url: url.to_owned(),
                headers: headers.to_vec(),
                body: body.clone(),
            });
            ready(
                self.replies
                    .borrow_mut()
                    .pop_front()
                    .unwrap_or_else(|| Err(ExportError::new("no reply queued"))),
            )
        }

        fn sleep(&self, ms: u64) -> impl Future<Output = ()> {
            self.sleeps.borrow_mut().push(ms);
            ready(())
        }
    }

    fn reply(status: u16, text: &str) -> Reply {
        Reply {
            status,
            text: text.to_owned(),
        }
    }

    fn config() -> Config {
        Config {
            account_id: "acct".to_owned(),
            api_token: "cf-token".to_owned(),
            prom_url: "https://prom.example/api/prom/push".to_owned(),
            prom_user: "123456".to_owned(),
            prom_token: "glc_secret".to_owned(),
        }
    }

    fn run(transport: &FakeTransport) -> Result<(), ExportError> {
        run_at(1_788_084_420_000, transport)
    }

    fn run_at(scheduled_ms: i64, transport: &FakeTransport) -> Result<(), ExportError> {
        let config = config();
        match pin!(run_export(scheduled_ms, &config, transport)).poll(&mut Context::from_waker(Waker::noop())) {
            Poll::Ready(result) => result,
            Poll::Pending => Err(ExportError::new("the export did not finish")),
        }
    }

    const ONE_ROW: &str = r#"{"data":{"viewer":{"accounts":[{"workersInvocationsAdaptive":[{"dimensions":{"scriptName":"tightlog-ai"},"sum":{"requests":10,"errors":0,"subrequests":2},"quantiles":{"cpuTimeP50":null,"cpuTimeP99":900}}]}]}}}"#;

    #[test]
    fn posts_the_query_to_cloudflare_then_the_series_to_the_prometheus_url() {
        let transport = FakeTransport::new(vec![Ok(reply(200, ONE_ROW)), Ok(reply(200, ""))]);
        assert_eq!(run(&transport), Ok(()));

        let calls = transport.calls.borrow();
        assert_eq!(
            calls.iter().map(|call| call.url.as_str()).collect::<Vec<_>>(),
            [graphql::ENDPOINT, "https://prom.example/api/prom/push"]
        );
        assert_eq!(
            calls[0].headers,
            [
                ("Authorization", "Bearer cf-token".to_owned()),
                ("Content-Type", "application/json".to_owned())
            ]
        );
    }

    #[test]
    fn pushes_nothing_when_graphql_fails_so_the_exporter_does_not_report_up() {
        let transport = FakeTransport::new(vec![Ok(reply(403, "nope"))]);
        assert_eq!(
            run(&transport),
            Err(ExportError::new("cloudflare graphql failed: 403 nope"))
        );
        assert_eq!(transport.whats(), ["cloudflare graphql"]);
        assert!(transport.sleeps.borrow().is_empty());
    }

    fn timed_out(what: &str) -> Result<Reply, ExportError> {
        Err(ExportError::new(format!("{what} timed out after 10000 ms")))
    }

    #[test]
    fn retries_a_timed_out_call_after_a_pause() -> Result<(), ExportError> {
        let transport = FakeTransport::new(vec![
            timed_out("cloudflare graphql"),
            Ok(reply(200, ONE_ROW)),
            timed_out("remote_write"),
            Ok(reply(200, "")),
        ]);
        run(&transport)?;
        assert_eq!(
            transport.whats(),
            [
                "cloudflare graphql",
                "cloudflare graphql",
                "remote_write",
                "remote_write"
            ]
        );
        assert_eq!(*transport.sleeps.borrow(), [1_000, 1_000]);
        Ok(())
    }

    #[test]
    fn retries_a_429_or_5xx_reply_with_a_longer_pause_each_time() -> Result<(), ExportError> {
        let transport = FakeTransport::new(vec![
            Ok(reply(200, ONE_ROW)),
            Ok(reply(503, "busy")),
            Ok(reply(429, "slow down")),
            Ok(reply(200, "")),
        ]);
        run(&transport)?;
        assert_eq!(
            transport.whats(),
            ["cloudflare graphql", "remote_write", "remote_write", "remote_write"]
        );
        assert_eq!(*transport.sleeps.borrow(), [1_000, 2_000]);
        Ok(())
    }

    #[test]
    fn gives_up_after_three_attempts_and_says_so() {
        let transport = FakeTransport::new(vec![
            timed_out("cloudflare graphql"),
            Ok(reply(502, "bad gateway")),
            timed_out("cloudflare graphql"),
        ]);
        assert_eq!(
            run(&transport),
            Err(ExportError::new(
                "cloudflare graphql timed out after 10000 ms (3 attempts)"
            ))
        );
        assert_eq!(transport.whats(), ["cloudflare graphql"; 3]);
        assert_eq!(*transport.sleeps.borrow(), [1_000, 2_000]);
    }

    #[test]
    fn reports_a_5xx_reply_that_outlasts_the_retries() {
        let transport = FakeTransport::new(vec![
            Ok(reply(200, ONE_ROW)),
            Ok(reply(500, "a")),
            Ok(reply(500, "b")),
            Ok(reply(500, "c")),
        ]);
        assert_eq!(
            run(&transport),
            Err(ExportError::new("remote_write failed: 500 c (3 attempts)"))
        );
        assert_eq!(transport.whats().len(), 4);
    }

    #[test]
    fn fails_when_remote_write_rejects_the_push() {
        let transport = FakeTransport::new(vec![Ok(reply(200, ONE_ROW)), Ok(reply(400, "rejected sample"))]);
        assert_eq!(
            run(&transport),
            Err(ExportError::new("remote_write failed: 400 rejected sample"))
        );
        assert_eq!(transport.whats(), ["cloudflare graphql", "remote_write"]);
        assert!(transport.sleeps.borrow().is_empty());
    }

    #[test]
    fn treats_only_429_and_5xx_as_transient() {
        assert!(is_transient(429));
        assert!(is_transient(500));
        assert!(is_transient(599));
        assert!(!is_transient(200));
        assert!(!is_transient(400));
        assert!(!is_transient(403));
        assert!(!is_transient(600));
    }

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Golden {
        scheduled_time_ms: i64,
        graphql_response: String,
        graphql_request_body: String,
        remote_write_headers: BTreeMap<String, String>,
        protobuf_hex: String,
        snappy_hex: String,
    }

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().fold(String::new(), |mut out, b| {
            let _ = write!(out, "{b:02x}");
            out
        })
    }

    #[test]
    fn matches_the_bytes_the_typescript_worker_sends() -> Result<(), Box<dyn std::error::Error>> {
        let golden: Golden = serde_json::from_str(include_str!("../fixtures/golden.json"))?;
        let transport = FakeTransport::new(vec![Ok(reply(200, &golden.graphql_response)), Ok(reply(200, ""))]);
        run_at(golden.scheduled_time_ms, &transport)?;

        let calls = transport.calls.borrow();
        let Body::Json(query) = &calls[0].body else {
            return Err("the graphql body is not JSON".into());
        };
        assert_eq!(query, &golden.graphql_request_body);

        let headers: BTreeMap<String, String> = calls[1]
            .headers
            .iter()
            .map(|(name, value)| ((*name).to_owned(), value.clone()))
            .collect();
        assert_eq!(headers, golden.remote_write_headers);

        let Body::Protobuf(snappy) = &calls[1].body else {
            return Err("the remote_write body is not protobuf".into());
        };
        let protobuf = snap::raw::Decoder::new().decompress_vec(snappy)?;
        assert_eq!(hex(&protobuf), golden.protobuf_hex);

        let typescript_snappy = (0..golden.snappy_hex.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&golden.snappy_hex[i..i + 2], 16))
            .collect::<Result<Vec<u8>, _>>()?;
        assert_eq!(snap::raw::Decoder::new().decompress_vec(&typescript_snappy)?, protobuf);
        Ok(())
    }

    #[test]
    fn runs_the_cron_once_per_export_window() {
        let cron = format!(r#""crons": ["*/{} * * * *"]"#, EXPORT_WINDOW_MS / 60_000);
        assert!(include_str!("../wrangler.jsonc").contains(&cron));
    }
}
