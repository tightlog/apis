use std::future::{Future, poll_fn};
use std::pin::pin;
use std::task::Poll;

use crate::error::ExportError;

pub const REQUEST_TIMEOUT_MS: u64 = 10_000;

pub async fn with_timeout<T>(
    what: &str,
    request: impl Future<Output = Result<T, ExportError>>,
    timer: impl Future<Output = ()>,
) -> Result<T, ExportError> {
    let mut request = pin!(request);
    let mut timer = pin!(timer);
    poll_fn(|cx| {
        if let Poll::Ready(result) = request.as_mut().poll(cx) {
            return Poll::Ready(result);
        }
        if timer.as_mut().poll(cx).is_ready() {
            return Poll::Ready(Err(ExportError::new(format!(
                "{what} timed out after {REQUEST_TIMEOUT_MS} ms"
            ))));
        }
        Poll::Pending
    })
    .await
}

#[cfg(test)]
mod tests {
    use std::future::{pending, ready};
    use std::pin::pin;
    use std::task::{Context, Poll, Waker};

    use super::*;

    fn poll_once<T>(future: impl Future<Output = T>) -> Option<T> {
        match pin!(future).poll(&mut Context::from_waker(Waker::noop())) {
            Poll::Ready(value) => Some(value),
            Poll::Pending => None,
        }
    }

    #[test]
    fn returns_the_response_when_it_arrives_first() {
        assert_eq!(
            poll_once(with_timeout("remote_write", ready(Ok(7)), pending())),
            Some(Ok(7))
        );
    }

    #[test]
    fn passes_a_request_error_through_without_a_retry() {
        let failed: Result<(), ExportError> = Err(ExportError::new("remote_write failed: 400 bad"));
        assert_eq!(
            poll_once(with_timeout("remote_write", ready(failed.clone()), ready(()))),
            Some(failed)
        );
    }

    #[test]
    fn fails_when_the_timer_fires_first() {
        assert_eq!(
            poll_once(with_timeout::<()>("cloudflare graphql", pending(), ready(()))),
            Some(Err(ExportError::new("cloudflare graphql timed out after 10000 ms")))
        );
    }

    #[test]
    fn waits_while_neither_side_is_ready() {
        assert_eq!(
            poll_once(with_timeout::<()>("remote_write", pending(), pending())),
            None
        );
    }
}
