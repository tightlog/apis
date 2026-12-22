use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use crate::error::ExportError;
use crate::graphql::{is_ok, truncate};
use crate::protobuf::encode_write_request;
use crate::series::TimeSeries;

pub fn body(series: &[TimeSeries]) -> Result<Vec<u8>, ExportError> {
    snap::raw::Encoder::new()
        .compress_vec(&encode_write_request(series))
        .map_err(|e| ExportError::new(format!("snappy compress failed: {e}")))
}

pub fn headers(user: &str, token: &str) -> [(&'static str, String); 5] {
    [
        (
            "Authorization",
            format!("Basic {}", STANDARD.encode(format!("{user}:{token}"))),
        ),
        ("Content-Type", "application/x-protobuf".to_owned()),
        ("Content-Encoding", "snappy".to_owned()),
        ("X-Prometheus-Remote-Write-Version", "0.1.0".to_owned()),
        ("User-Agent", "tightlog-metrics-exporter".to_owned()),
    ]
}

pub fn check_response(status: u16, detail: &str) -> Result<(), ExportError> {
    if is_ok(status) {
        return Ok(());
    }
    Err(ExportError::new(format!(
        "remote_write failed: {status} {}",
        truncate(detail)
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_any_2xx_status() {
        assert_eq!(check_response(200, ""), Ok(()));
        assert_eq!(check_response(204, ""), Ok(()));
    }
}
