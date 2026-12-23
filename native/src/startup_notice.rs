#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BootstrapFailure {
    ServiceStart,
    ServiceTimeout,
    Window,
}

impl BootstrapFailure {
    pub fn fragment(self) -> &'static str {
        match self {
            Self::ServiceStart => "startup-service",
            Self::ServiceTimeout => "startup-timeout",
            Self::Window => "startup-window",
        }
    }
}

/// A native start can fail before the local asset begins executing. Retain the
/// failure until that exact page has loaded, or deliver it immediately if ready.
pub struct BootstrapNotice<P> {
    page: Option<P>,
    pending: Option<BootstrapFailure>,
    failed: bool,
}

impl<P: Clone> BootstrapNotice<P> {
    pub fn new() -> Self {
        Self {
            page: None,
            pending: None,
            failed: false,
        }
    }

    pub fn page_finished(&mut self, page: P) -> Option<(P, BootstrapFailure)> {
        self.page = Some(page.clone());
        self.pending.take().map(|reason| (page, reason))
    }

    pub fn fail(&mut self, reason: BootstrapFailure) -> Option<(P, BootstrapFailure)> {
        if self.failed {
            return None;
        }
        self.failed = true;
        if let Some(page) = &self.page {
            Some((page.clone(), reason))
        } else {
            self.pending = Some(reason);
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_before_the_asset_load_waits_for_the_local_page() {
        let mut state = BootstrapNotice::new();
        assert_eq!(state.fail(BootstrapFailure::ServiceStart), None);
        assert_eq!(
            state.page_finished("startup.html"),
            Some(("startup.html", BootstrapFailure::ServiceStart))
        );
        assert_eq!(state.page_finished("startup.html"), None);
    }

    #[test]
    fn success_remains_quiet_and_the_late_timeout_is_delivered_once() {
        let mut state = BootstrapNotice::new();
        assert_eq!(state.page_finished("startup.html"), None);
        assert_eq!(
            state.fail(BootstrapFailure::ServiceTimeout),
            Some(("startup.html", BootstrapFailure::ServiceTimeout))
        );
        assert_eq!(state.fail(BootstrapFailure::Window), None);
    }

    #[test]
    fn failure_codes_are_fixed_opaque_fragments() {
        assert_eq!(BootstrapFailure::ServiceStart.fragment(), "startup-service");
        assert_eq!(
            BootstrapFailure::ServiceTimeout.fragment(),
            "startup-timeout"
        );
        assert_eq!(BootstrapFailure::Window.fragment(), "startup-window");
    }
}
