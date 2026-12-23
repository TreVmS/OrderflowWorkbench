//! Bounded callback coordinator. The caller supplies its own reader; this crate does no credential I/O.
use std::sync::mpsc;
use std::time::Duration;

#[derive(Default)]
pub struct LaunchAccess {
    pub session: Option<String>,
    pub unavailable: bool,
}

impl LaunchAccess {
    pub fn unavailable() -> Self {
        Self {
            unavailable: true,
            session: None,
        }
    }

    pub fn read<E>(session: impl FnOnce() -> Result<Option<String>, E>) -> Self {
        match session() {
            Ok(session) => Self {
                session,
                unavailable: false,
            },
            Err(_) => Self::unavailable(),
        }
    }
}

pub fn bounded_auto_read(
    timeout: Duration,
    read: impl FnOnce() -> LaunchAccess + Send + 'static,
) -> LaunchAccess {
    let (result, receive) = mpsc::sync_channel(1);
    let worker = std::thread::Builder::new().name("workbench-fixture-read".into());
    if worker
        .spawn(move || {
            let _ = result.send(read());
        })
        .is_err()
    {
        return LaunchAccess::unavailable();
    }
    receive
        .recv_timeout(timeout)
        .unwrap_or_else(|_| LaunchAccess::unavailable())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_record_is_distinct_from_denial() {
        let missing = LaunchAccess::read(|| Ok::<_, ()>(None));
        let denied = LaunchAccess::read(|| Err("denied"));
        assert!(!missing.unavailable && missing.session.is_none());
        assert!(denied.unavailable && denied.session.is_none());
    }

    #[test]
    fn bounded_reads_do_not_delay_the_lock_screen() {
        let result = bounded_auto_read(Duration::from_millis(10), || {
            std::thread::sleep(Duration::from_secs(2));
            LaunchAccess::read(|| Ok::<_, ()>(Some("late".to_string())))
        });
        assert!(result.unavailable && result.session.is_none());
    }
}
