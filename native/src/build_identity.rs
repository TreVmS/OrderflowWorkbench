// Only the source revision and the actual staged web bundle ID are eligible;
// no paths, environment values, account material, or what is on this device.
pub fn web_id(s: &str) -> Option<&str> {
    let v = s.trim();
    (v.len() >= 8
        && v.len() <= 64
        && v.bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_')))
    .then_some(v)
}

pub fn stamp(revision: Option<&str>, dirty: bool, web: &str) -> String {
    let r = revision.and_then(|s| {
        ((s.len() == 40 || s.len() == 64) && s.bytes().all(|c| c.is_ascii_hexdigit()))
            .then(|| s[..12].to_ascii_lowercase())
    });
    let w = web_id(web).map(|id| &id[..id.len().min(12)]);
    match (r, w) {
        (Some(r), Some(w)) => format!("{r}{}.{w}", if dirty { "-modified" } else { "" }),
        (Some(r), None) => format!("{r}{}-unstaged", if dirty { "-modified" } else { "" }),
        (None, Some(w)) => format!("web-{w}"),
        (None, None) => "unstaged".into(),
    }
}

/// A Git export label identifies its base, not unmodified working-copy status.
pub fn stamp_source(revision: Option<&str>, dirty: bool, archive_base: &str, web: &str) -> String {
    if revision.is_some() {
        return stamp(revision, dirty, web);
    }
    let base = archive_base.trim();
    if (base.len() == 40 || base.len() == 64) && base.bytes().all(|c| c.is_ascii_hexdigit()) {
        return format!("source-base-{}", stamp(Some(base), false, web));
    }
    stamp(None, false, web)
}

#[cfg(test)]
mod tests {
    use super::*;
    const CLEAN: &str = concat!("1234567890abcdef", "1234567890abcdef", "12345678");
    #[test]
    fn release_uses_real_revision_and_staged_identifier() {
        assert_eq!(
            stamp(Some(CLEAN), false, "aB12-cD34_eF56gH78iJ\n"),
            "1234567890ab.aB12-cD34_eF"
        );
        assert_ne!(
            stamp(Some(CLEAN), false, "aB12-cD34_eF56gH78iJ"),
            stamp(Some(CLEAN), false, "zA12-cD34_eF56gH78iJ")
        );
        assert!(stamp(Some(CLEAN), true, "aB12-cD34_eF56gH78iJ").contains("-modified."));
    }
    #[test]
    fn git_archive_base_is_labelled_separately_and_never_approved_as_clean_git() {
        let w = "0123456789ABCDEFG";
        assert_eq!(stamp_source(None, false, CLEAN, w), "source-base-1234567890ab.0123456789AB");
        assert_ne!(stamp_source(None, false, CLEAN, w), stamp(Some(CLEAN), false, w));
        assert_eq!(stamp_source(None, false, "$Format:%H$", w), "web-0123456789AB");
        assert_eq!(stamp_source(Some(CLEAN), true, "$Format:%H$", w), "1234567890ab-modified.0123456789AB");
        assert_eq!(stamp_source(None, false, "working copy", ""), "unstaged");
    }

    #[test]
    fn source_archive_development_and_unsupported_values_fail_closed() {
        assert_eq!(stamp(None, false, "0123456789ABCDEFG"), "web-0123456789AB");
        assert_eq!(stamp(Some(CLEAN), false, ""), "1234567890ab-unstaged");
        assert_eq!(stamp(None, false, ""), "unstaged");
        assert_eq!(
            stamp(Some("workspaces/build"), false, "invalid/web/path"),
            "unstaged"
        );
        assert_eq!(web_id("next_build\ncargo:rustc-env=TOKEN=synthetic"), None);
        assert!(web_id(&"X".repeat(65)).is_none());
    }
}
