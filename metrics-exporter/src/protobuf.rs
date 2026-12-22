use std::collections::BTreeMap;

use crate::series::TimeSeries;

const WIRE_VARINT: u64 = 0;
const WIRE_FIXED64: u64 = 1;
const WIRE_LENGTH: u64 = 2;

#[expect(clippy::cast_possible_truncation, reason = "each byte holds 7 bits of the value")]
fn write_varint(out: &mut Vec<u8>, mut value: u64) {
    while value > 0x7f {
        out.push((value & 0x7f) as u8 | 0x80);
        value >>= 7;
    }
    out.push(value as u8);
}

fn write_tag(out: &mut Vec<u8>, field: u64, wire: u64) {
    write_varint(out, (field << 3) | wire);
}

fn write_length_delimited(out: &mut Vec<u8>, field: u64, bytes: &[u8]) {
    write_tag(out, field, WIRE_LENGTH);
    write_varint(out, bytes.len() as u64);
    out.extend_from_slice(bytes);
}

fn encode_label(name: &str, value: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(name.len() + value.len() + 4);
    write_length_delimited(&mut out, 1, name.as_bytes());
    write_length_delimited(&mut out, 2, value.as_bytes());
    out
}

fn encode_sample(value: f64, timestamp_ms: i64) -> Vec<u8> {
    let mut out = Vec::with_capacity(16);
    write_tag(&mut out, 1, WIRE_FIXED64);
    out.extend_from_slice(&value.to_le_bytes());
    write_tag(&mut out, 2, WIRE_VARINT);
    write_varint(&mut out, timestamp_ms.cast_unsigned());
    out
}

fn encode_time_series(series: &TimeSeries) -> Vec<u8> {
    let mut labels = BTreeMap::from([("__name__", series.name.as_str())]);
    labels.extend(
        series
            .labels
            .iter()
            .map(|(name, value)| (name.as_str(), value.as_str())),
    );

    let mut out = Vec::new();
    for (name, value) in labels {
        write_length_delimited(&mut out, 1, &encode_label(name, value));
    }
    write_length_delimited(&mut out, 2, &encode_sample(series.value, series.timestamp_ms));
    out
}

pub fn encode_write_request(series: &[TimeSeries]) -> Vec<u8> {
    let mut out = Vec::new();
    for ts in series {
        write_length_delimited(&mut out, 1, &encode_time_series(ts));
    }
    out
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use prost::Message;

    use super::*;

    #[derive(Clone, PartialEq, prost::Message)]
    struct WriteRequest {
        #[prost(message, repeated, tag = "1")]
        timeseries: Vec<ProtoTimeSeries>,
    }

    #[derive(Clone, PartialEq, prost::Message)]
    struct ProtoTimeSeries {
        #[prost(message, repeated, tag = "1")]
        labels: Vec<Label>,
        #[prost(message, repeated, tag = "2")]
        samples: Vec<Sample>,
    }

    #[derive(Clone, PartialEq, prost::Message)]
    struct Label {
        #[prost(string, tag = "1")]
        name: String,
        #[prost(string, tag = "2")]
        value: String,
    }

    #[derive(Clone, PartialEq, prost::Message)]
    struct Sample {
        #[prost(double, tag = "1")]
        value: f64,
        #[prost(int64, tag = "2")]
        timestamp: i64,
    }

    fn label(name: &str, value: &str) -> Label {
        Label {
            name: name.to_owned(),
            value: value.to_owned(),
        }
    }

    fn decode(series: &[TimeSeries]) -> Result<WriteRequest, prost::DecodeError> {
        WriteRequest::decode(encode_write_request(series).as_slice())
    }

    #[test]
    fn encodes_the_name_labels_value_and_timestamp_of_a_series() -> Result<(), prost::DecodeError> {
        let series = [TimeSeries::gauge(
            "cloudflare_worker_requests",
            BTreeMap::from([("script_name".to_owned(), "tightlog-ai".to_owned())]),
            120.0,
            1_700_000_000_000,
        )];

        assert_eq!(
            decode(&series)?,
            WriteRequest {
                timeseries: vec![ProtoTimeSeries {
                    labels: vec![
                        label("__name__", "cloudflare_worker_requests"),
                        label("script_name", "tightlog-ai"),
                    ],
                    samples: vec![Sample {
                        value: 120.0,
                        timestamp: 1_700_000_000_000,
                    }],
                }],
            }
        );
        Ok(())
    }

    #[test]
    fn sorts_labels_so_name_comes_first() -> Result<(), prost::DecodeError> {
        let series = [TimeSeries::gauge(
            "m",
            BTreeMap::from([
                ("zeta".to_owned(), "z".to_owned()),
                ("alpha".to_owned(), "a".to_owned()),
            ]),
            1.0,
            1,
        )];

        let names: Vec<String> = decode(&series)?.timeseries[0]
            .labels
            .iter()
            .map(|l| l.name.clone())
            .collect();
        assert_eq!(names, ["__name__", "alpha", "zeta"]);
        Ok(())
    }

    #[test]
    fn writes_zero_values_and_empty_labels_on_the_wire() {
        let series = [TimeSeries::gauge(
            "z",
            BTreeMap::from([("e".to_owned(), String::new())]),
            0.0,
            0,
        )];
        assert_eq!(
            encode_write_request(&series),
            [
                0x0a, 0x23, 0x0a, 0x0d, 0x0a, 0x08, b'_', b'_', b'n', b'a', b'm', b'e', b'_', b'_', 0x12, 0x01, b'z',
                0x0a, 0x05, 0x0a, 0x01, b'e', 0x12, 0x00, 0x12, 0x0b, 0x09, 0, 0, 0, 0, 0, 0, 0, 0, 0x10, 0x00,
            ]
        );
    }

    #[test]
    fn encodes_multi_byte_varints() {
        let mut out = Vec::new();
        write_varint(&mut out, 300);
        assert_eq!(out, [0xac, 0x02]);
    }
}
