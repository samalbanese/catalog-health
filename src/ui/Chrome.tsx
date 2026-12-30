export function StudioLogo() {
  return (
    <span className="studio-logo" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

interface StudioHeaderProps {
  onBrandClick?: () => void;
  onReturn?: () => void;
  current?: "workspace" | "replay" | "verify";
}

export function StudioHeader({ onBrandClick, onReturn, current = "workspace" }: StudioHeaderProps) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="mast">
        <a
          className="mark"
          href={location.pathname}
          onClick={
            onBrandClick
              ? (e) => {
                  e.preventDefault();
                  onBrandClick();
                }
              : undefined
          }
        >
          <StudioLogo />
          <span>
            Marketplace <span className="mark-sub">Operations Studio</span>
          </span>
        </a>
        <nav aria-label="Page">
          {current === "workspace" ? (
            <>
              {onReturn ? (
                <button type="button" className="link" onClick={onReturn}>
                  Back to title review
                </button>
              ) : (
                <a href={location.pathname}>Title review</a>
              )}
              <span className="localFlag">Local only</span>
              <a href="#how-it-checks">How it checks</a>
            </>
          ) : (
            <>
              <a href={location.pathname}>Title review</a>
              <a href="?workspace">Full workspace</a>
              <span className="localFlag">Local only</span>
            </>
          )}
          <a href="https://github.com/samalbanese/catalog-health">Source ↗</a>
        </nav>
      </header>
    </>
  );
}

export function StudioFooter() {
  return (
    <footer className="foot mono">
      <span>Your file is read in this tab and never uploaded.</span>
      <span className="foot-links">
        <a href="https://samalbanese.com/">About Sam</a>
        <a href="https://github.com/samalbanese/catalog-health">GitHub</a>
        <span>MIT license · Sam Albanese</span>
      </span>
    </footer>
  );
}
