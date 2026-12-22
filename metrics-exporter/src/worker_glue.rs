use std::time::Duration;

use worker::js_sys::{Error as JsError, Uint8Array};
use worker::wasm_bindgen::JsValue;
use worker::{Delay, Env, Fetch, Headers, Method, Request, RequestInit};

use crate::error::ExportError;
use crate::export::{Body, Config, Reply, Transport, run_export};
use crate::timeout::{REQUEST_TIMEOUT_MS, with_timeout};

struct WorkerFetch;

impl Transport for WorkerFetch {
    async fn post(
        &self,
        what: &str,
        url: &str,
        headers: &[(&'static str, String)],
        body: &Body,
    ) -> Result<Reply, ExportError> {
        let failed = |e: worker::Error| ExportError::new(format!("{what} failed: {e}"));
        let request = async {
            let request_headers = Headers::new();
            for (name, value) in headers {
                request_headers.set(name, value).map_err(failed)?;
            }
            let body: JsValue = match body {
                Body::Json(text) => JsValue::from_str(text),
                Body::Protobuf(bytes) => Uint8Array::from(bytes.as_slice()).into(),
            };
            let mut init = RequestInit::new();
            init.with_method(Method::Post)
                .with_headers(request_headers)
                .with_body(Some(body));
            let request = Request::new_with_init(url, &init).map_err(failed)?;
            let mut response = Fetch::Request(request).send().await.map_err(failed)?;
            let status = response.status_code();
            let text = response.text().await.map_err(failed)?;
            Ok(Reply { status, text })
        };
        with_timeout(what, request, Delay::from(Duration::from_millis(REQUEST_TIMEOUT_MS))).await
    }

    async fn sleep(&self, ms: u64) {
        Delay::from(Duration::from_millis(ms)).await;
    }
}

fn required(env: &Env, name: &str) -> Result<String, ExportError> {
    env.var(name)
        .map(|value| value.to_string())
        .map_err(|_| ExportError::new(format!("{name} is not set")))
}

fn config(env: &Env) -> Result<Config, ExportError> {
    Ok(Config {
        account_id: required(env, "CF_ACCOUNT_ID")?,
        api_token: required(env, "CF_API_TOKEN")?,
        prom_url: required(env, "GRAFANA_PROM_URL")?,
        prom_user: required(env, "GRAFANA_PROM_USER")?,
        prom_token: required(env, "GRAFANA_PROM_TOKEN")?,
    })
}

#[expect(
    clippy::cast_possible_truncation,
    reason = "scheduledTime is a whole number of milliseconds"
)]
fn millis(scheduled_time: f64) -> i64 {
    scheduled_time as i64
}

mod scheduled_export {
    use worker::wasm_bindgen::prelude::wasm_bindgen;

    use super::{JsError, JsValue, WorkerFetch, config, millis, run_export};

    #[wasm_bindgen(
        wasm_bindgen = ::worker::wasm_bindgen,
        wasm_bindgen_futures = ::worker::wasm_bindgen_futures,
        js_sys = ::worker::js_sys
    )]
    pub async fn scheduled(
        event: ::worker::worker_sys::ScheduledEvent,
        env: ::worker::Env,
        _ctx: ::worker::worker_sys::ScheduleContext,
    ) -> Result<JsValue, JsValue> {
        let scheduled_ms = millis(::worker::ScheduledEvent::from(event).schedule());
        let result = match config(&env) {
            Ok(config) => run_export(scheduled_ms, &config, &WorkerFetch).await,
            Err(error) => Err(error),
        };
        result
            .map(|()| JsValue::UNDEFINED)
            .map_err(|error| JsError::new(&error.to_string()).into())
    }
}
