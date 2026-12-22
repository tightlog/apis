use std::collections::BTreeMap;

use serde::Deserialize;

#[derive(Debug, Clone, PartialEq)]
pub struct WorkerStat {
    pub script_name: String,
    pub requests: f64,
    pub errors: f64,
    pub subrequests: f64,
    pub cpu_time_p50: Option<f64>,
    pub cpu_time_p99: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeSeries {
    pub name: String,
    pub labels: BTreeMap<String, String>,
    pub value: f64,
    pub timestamp_ms: i64,
}

impl TimeSeries {
    pub fn gauge(name: &str, labels: BTreeMap<String, String>, value: f64, timestamp_ms: i64) -> Self {
        Self {
            name: name.to_owned(),
            labels,
            value,
            timestamp_ms,
        }
    }
}

type Field = fn(&WorkerStat) -> Option<f64>;

const GAUGES: [(&str, Field); 5] = [
    ("cloudflare_worker_requests", |s| Some(s.requests)),
    ("cloudflare_worker_errors", |s| Some(s.errors)),
    ("cloudflare_worker_subrequests", |s| Some(s.subrequests)),
    ("cloudflare_worker_cpu_time_p50_microseconds", |s| s.cpu_time_p50),
    ("cloudflare_worker_cpu_time_p99_microseconds", |s| s.cpu_time_p99),
];

pub fn script_labels(script_name: &str) -> BTreeMap<String, String> {
    BTreeMap::from([("script_name".to_owned(), script_name.to_owned())])
}

pub fn build_series(stats: &[WorkerStat], timestamp_ms: i64) -> Vec<TimeSeries> {
    stats
        .iter()
        .flat_map(|stat| {
            GAUGES.iter().filter_map(move |(name, field)| {
                field(stat)
                    .filter(|value| value.is_finite())
                    .map(|value| TimeSeries::gauge(name, script_labels(&stat.script_name), value, timestamp_ms))
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const TS: i64 = 1_700_000_000_000;

    fn stat(cpu_time_p50: Option<f64>, cpu_time_p99: Option<f64>) -> WorkerStat {
        WorkerStat {
            script_name: "tightlog-ai".to_owned(),
            requests: 120.0,
            errors: 3.0,
            subrequests: 45.0,
            cpu_time_p50,
            cpu_time_p99,
        }
    }

    #[test]
    fn builds_one_gauge_per_present_field_and_drops_null_quantiles() {
        let labels = script_labels("tightlog-ai");
        assert_eq!(
            build_series(&[stat(Some(800.0), None)], TS),
            vec![
                TimeSeries::gauge("cloudflare_worker_requests", labels.clone(), 120.0, TS),
                TimeSeries::gauge("cloudflare_worker_errors", labels.clone(), 3.0, TS),
                TimeSeries::gauge("cloudflare_worker_subrequests", labels.clone(), 45.0, TS),
                TimeSeries::gauge("cloudflare_worker_cpu_time_p50_microseconds", labels, 800.0, TS),
            ]
        );
    }

    #[test]
    fn drops_values_that_are_not_finite() {
        let names: Vec<String> = build_series(&[stat(Some(f64::NAN), Some(f64::INFINITY))], TS)
            .into_iter()
            .map(|s| s.name)
            .collect();
        assert_eq!(
            names,
            [
                "cloudflare_worker_requests",
                "cloudflare_worker_errors",
                "cloudflare_worker_subrequests"
            ]
        );
    }

    #[test]
    fn labels_each_series_with_only_the_script_name() {
        let series = build_series(&[stat(Some(1.0), Some(2.0))], TS);
        assert!(series.iter().all(|s| s.labels == script_labels("tightlog-ai")));
        assert_eq!(series.len(), 5);
    }

    #[test]
    fn returns_nothing_for_no_scripts() {
        assert_eq!(build_series(&[], TS), vec![]);
    }
}
