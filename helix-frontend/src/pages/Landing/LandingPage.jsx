import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSelector } from 'react-redux'
import {
  RiArrowRightLine,
  RiArrowUpLine,
  RiCloseLine,
  RiGithubFill,
  RiMailLine,
  RiShieldCheckLine,
} from 'react-icons/ri'
import { selectIsAuthenticated } from '../../redux/slices/authSlice'
import ICSRLogo from '../../assets/ICSR-LOGO.png'
import PrecisionOncologyCanvas from './PrecisionOncologyCanvas'
import './LandingPage.css'

/* ─────────────────────────────────────────────────────────────────────────────
   Institutional Footer Info Content — authentic reference dialogs
   for informational links without standalone routes.
   ───────────────────────────────────────────────────────────────────────────── */
const FOOTER_INFO_DOCS = {
  about: {
    title: 'About Onco Sphere',
    category: 'Institutional Overview',
    body: 'Onco Sphere is an oncology clinical intelligence and research management platform engineered for cancer institutes, multidisciplinary care teams, and clinical investigators. It unifies longitudinal patient records, visit histories, and research protocol workflows within a role-governed environment.',
  },
  mission: {
    title: 'Our Mission',
    category: 'Clinical Vision',
    body: 'Clinical Intelligence for Better Oncology Outcomes. Our mission is to eliminate fragmented oncology data by providing clinicians, care coordinators, and researchers with a single, high-precision line of sight across every patient journey and research protocol.',
  },
  contact: {
    title: 'Contact & Institutional Inquiries',
    category: 'Clinical & Research Desk',
    body: 'For institutional onboarding, researcher credentialing, or clinical registry inquiries, please contact your institute administrator or reach our coordination desk at clinical-support@oncosphere.org. Prospective researchers may also submit credentials directly via the Researcher Application portal.',
  },
  help: {
    title: 'Help Center',
    category: 'Platform Guidance',
    body: 'Access role-based guidance for Super Administrators, Clinical Administrators, and Credentialed Researchers. Authorised personnel can manage account security, institutional report templates, and patient longitudinal records directly from the authenticated dashboard.',
  },
  faqs: {
    title: 'Frequently Asked Questions',
    category: 'Resources & Support',
    body: 'How do researchers request access? Submit a 5-step credential application via the Sign Up / Register portal for administrator review. How are patient records protected? Access is strictly role-gated with continuous audit logging and encrypted session tokens.',
  },
  docs: {
    title: 'Platform Documentation',
    category: 'Technical & Clinical Reference',
    body: 'Onco Sphere provides structured workflows for patient registration, oncology staging & visit tracking, clinical receipt generation, and researcher application review. Full API and clinical schema specifications are available to authorised institutional administrators.',
  },
  support: {
    title: 'Technical Support',
    category: 'System Operations',
    body: 'For authentication assistance, password recovery, or session troubleshooting, use the Forgot Password workflow on the Sign In screen or contact your institution’s Super Administrator.',
  },
  privacy: {
    title: 'Privacy Policy',
    category: 'Legal & Data Governance',
    body: 'Onco Sphere processes clinical and research data strictly for authorised institutional healthcare and oncology research operations. Personal and patient health records are governed by role-based access controls, encrypted transport, and institutional audit policies.',
  },
  terms: {
    title: 'Terms of Service',
    category: 'Institutional Use Agreement',
    body: 'Access to Onco Sphere is restricted to credentialed healthcare professionals, authorised administrators, and approved clinical researchers. Users must maintain credential confidentiality and comply with institutional data governance standards.',
  },
  disclaimer: {
    title: 'Medical Disclaimer',
    category: 'Clinical Notice',
    body: 'Onco Sphere is a clinical intelligence and research documentation platform designed to support qualified oncology professionals. It does not substitute for independent clinical judgment, diagnostic evaluation, or direct physician oversight.',
  },
  accessibility: {
    title: 'Accessibility Statement',
    category: 'Inclusive Clinical Design',
    body: 'Onco Sphere is committed to high-contrast typography, keyboard-navigable controls, visible focus indicators, and reduced-motion support (prefers-reduced-motion) to ensure usability across clinical workstations and assistive technologies.',
  },
}

/* ─────────────────────────────────────────────────────────────────────────────
   LandingPage — Onco Sphere Clinical Intelligence Platform
   ───────────────────────────────────────────────────────────────────────────── */
export default function LandingPage() {
  const isAuthenticated = useSelector(selectIsAuthenticated)
  const [activeInfoKey, setActiveInfoKey] = useState(null)
  const rootRef = useRef(null)

  const activeInfo = activeInfoKey ? FOOTER_INFO_DOCS[activeInfoKey] : null

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Subtle ambient mouse light tracking via CSS custom properties (zero re-renders)
  useEffect(() => {
    const rootEl = rootRef.current
    if (!rootEl) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const handleMove = (e) => {
      const rect = rootEl.getBoundingClientRect()
      const xPct = (((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100).toFixed(2)
      const yPct = (((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100).toFixed(2)
      rootEl.style.setProperty('--lp-mx', `${xPct}%`)
      rootEl.style.setProperty('--lp-my', `${yPct}%`)
    }

    window.addEventListener('pointermove', handleMove, { passive: true })
    return () => window.removeEventListener('pointermove', handleMove)
  }, [])

  return (
    <div ref={rootRef} className="lp-root select-none">
      {/* ── Top Navigation Bar ────────────────────────────────────────── */}
      <header className="lp-navbar">
        <div className="lp-navbar-inner">
          <Link to="/" className="lp-brand" aria-label="Onco Sphere Home">
            <span className="lp-brand-mark">
              <img src={ICSRLogo} alt="Onco Sphere Logo" className="lp-brand-logo" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="lp-brand-name">Onco Sphere</span>
              <span className="lp-brand-sub">Clinical Intelligence</span>
            </span>
          </Link>

          <div className="lp-nav-actions">
            {isAuthenticated ? (
              <Link to="/dashboard" className="lp-nav-signup">
                <span>Dashboard</span>
                <RiArrowRightLine size={15} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="lp-nav-signin">
                  Sign In
                </Link>
                <Link to="/register/apply" className="lp-nav-signup">
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ── Cinematic Hero Section ────────────────────────────────────── */}
      <main className="lp-hero">
        <div className="lp-layer-grid" aria-hidden="true" />
        <div className="lp-layer-mouse-glow" aria-hidden="true" />
        <div className="lp-layer-ambient-a" aria-hidden="true" />
        <div className="lp-layer-ambient-b" aria-hidden="true" />
        <PrecisionOncologyCanvas />

        <div className="lp-hero-container">
          {/* Left Editorial Column */}
          <div className="lp-hero-copy">
            <div className="lp-badge">
              <RiShieldCheckLine size={14} className="text-[#35D6F2] shrink-0" />
              <span className="lp-badge-text">Clinical Intelligence Platform</span>
            </div>

            <h1 className="lp-h1">
              <span className="lp-h1-line1">Precision in Every Patient.</span>
              <span className="lp-h1-line2">Clarity in Every Protocol.</span>
            </h1>

            <p className="lp-desc">
              One intelligent platform connecting oncology workflows, clinical research and patient records.
            </p>

            <div className="lp-cta-row">
              <Link to={isAuthenticated ? '/dashboard' : '/login'} className="lp-cta-primary">
                <span>{isAuthenticated ? 'Open Dashboard' : 'Sign in to Onco Sphere'}</span>
                <RiArrowRightLine size={18} className="lp-arrow shrink-0" />
              </Link>

              {!isAuthenticated && (
                <Link to="/register/apply" className="lp-cta-secondary">
                  Register in Onco Sphere
                </Link>
              )}
            </div>

            <div className="lp-trust-strip">
              <span className="lp-trust-dot" aria-hidden="true" />
              <span className="lp-trust-text">
                Role-Governed Access&nbsp;·&nbsp;Audited Clinical Workflows&nbsp;·&nbsp;Institutional Oncology Use
              </span>
            </div>
          </div>

          {/* Right Scientific Orbital Visualization */}
          <div className="lp-visual-stage" aria-hidden="true">
            <div className="lp-orbital-wrap">
              <div className="lp-orbital-glow" />
              <div className="lp-ring-outer" />
              <div className="lp-ring-mid" />
              <div className="lp-ring-inner" />

              <div className="lp-orbital-core">
                <img src={ICSRLogo} alt="" className="lp-orbital-core-logo" />
                <span className="lp-orbital-core-label">Oncology Core</span>
              </div>

              <div className="lp-node-chip lp-node-chip--top">
                <span className="lp-node-dot bg-[#35D6F2]" />
                <span>Patient Registry</span>
              </div>
              <div className="lp-node-chip lp-node-chip--left">
                <span className="lp-node-dot bg-[#3987FF]" />
                <span>Clinical Visits</span>
              </div>
              <div className="lp-node-chip lp-node-chip--right">
                <span className="lp-node-dot bg-[#8874FF]" />
                <span>Research Governance</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ── Institutional Footer ──────────────────────────────────────── */}
      <footer className="lp-footer" role="contentinfo" aria-label="Onco Sphere Institutional Footer">
        <div className="lp-footer-inner">
          <div className="lp-footer-grid">
            {/* Brand Column */}
            <div className="lp-footer-brand-col flex flex-col items-start text-left">
              <div className="flex items-center gap-3 mb-3">
                <img
                  src={ICSRLogo}
                  alt="Onco Sphere Logo"
                  style={{ width: '32px', height: '32px', objectFit: 'contain' }}
                />
                <div className="flex flex-col leading-none">
                  <span className="text-base font-extrabold text-[#F4F8FF] tracking-tight">
                    Onco Sphere
                  </span>
                  <span className="text-[9px] font-semibold text-[#35D6F2] tracking-[0.2em] uppercase mt-1">
                    Clinical Intelligence
                  </span>
                </div>
              </div>

              <p className="text-xs font-semibold bg-gradient-to-r from-[#A6E8FF] via-[#35D6F2] to-[#3987FF] bg-clip-text text-transparent mb-2.5 tracking-wide">
                Clinical Intelligence for Better Oncology Outcomes
              </p>

              <p className="text-xs text-[#9EADC5] leading-relaxed max-w-sm mb-4">
                An integrated oncology research and clinical intelligence platform connecting longitudinal patient records, multidisciplinary care workflows, and protocol oversight.
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href="mailto:clinical-support@oncosphere.org"
                  className="lp-footer-contact-pill"
                  aria-label="Email Onco Sphere Clinical Coordination Desk"
                >
                  <RiMailLine size={14} className="text-[#35D6F2] shrink-0" />
                  <span>clinical-support@oncosphere.org</span>
                </a>
                <a
                  href="https://github.com/KayasSecret/Onco-Sphere--AI-Powered-Cancer-Institute-Management-Clinical-Research-Platform"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lp-footer-icon-btn"
                  aria-label="Official Onco Sphere GitHub Repository"
                  title="Official GitHub Repository"
                >
                  <RiGithubFill size={16} />
                </a>
              </div>
            </div>

            {/* Platform */}
            <nav aria-label="Platform Navigation" className="text-left">
              <h2 className="lp-footer-col-title">Platform</h2>
              <ul className="lp-footer-list">
                <li>
                  <Link to={isAuthenticated ? '/dashboard' : '/login'} className="lp-footer-link">
                    Clinical Intelligence
                  </Link>
                </li>
                <li>
                  <Link to={isAuthenticated ? '/patients' : '/login'} className="lp-footer-link">
                    Patient Records
                  </Link>
                </li>
                <li>
                  <Link to="/register/apply" className="lp-footer-link">
                    Clinical Research
                  </Link>
                </li>
                <li>
                  <Link to="/register/apply" className="lp-footer-link">
                    Clinical Trials
                  </Link>
                </li>
              </ul>
            </nav>

            {/* Explore */}
            <nav aria-label="Explore Onco Sphere" className="text-left">
              <h2 className="lp-footer-col-title">Explore</h2>
              <ul className="lp-footer-list">
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('about')} className="lp-footer-link">
                    About Onco Sphere
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('mission')} className="lp-footer-link">
                    Our Mission
                  </button>
                </li>
                <li>
                  <Link to="/register/apply" className="lp-footer-link">
                    Research &amp; Innovation
                  </Link>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('contact')} className="lp-footer-link">
                    Contact Us
                  </button>
                </li>
              </ul>
            </nav>

            {/* Resources & Support */}
            <nav aria-label="Resources and Support" className="text-left">
              <h2 className="lp-footer-col-title">Resources &amp; Support</h2>
              <ul className="lp-footer-list">
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('help')} className="lp-footer-link">
                    Help Center
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('faqs')} className="lp-footer-link">
                    FAQs
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('docs')} className="lp-footer-link">
                    Documentation
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('support')} className="lp-footer-link">
                    Technical Support
                  </button>
                </li>
              </ul>
            </nav>

            {/* Legal & Privacy */}
            <nav aria-label="Legal and Privacy" className="text-left">
              <h2 className="lp-footer-col-title">Legal &amp; Privacy</h2>
              <ul className="lp-footer-list">
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('privacy')} className="lp-footer-link">
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('terms')} className="lp-footer-link">
                    Terms of Service
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('disclaimer')} className="lp-footer-link">
                    Medical Disclaimer
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoKey('accessibility')} className="lp-footer-link">
                    Accessibility
                  </button>
                </li>
              </ul>
            </nav>
          </div>

          <div className="lp-footer-bottom">
            <div className="flex flex-col md:flex-row md:items-center gap-1.5 md:gap-4 text-center md:text-left">
              <span className="text-xs font-medium text-[#F4F8FF] whitespace-nowrap">
                &copy; 2026 Onco Sphere. All rights reserved.
              </span>
              <span className="hidden md:inline text-slate-700">|</span>
              <span className="text-[11px] text-[#9EADC5] leading-relaxed">
                Access to institutional oncology records and workflows is role-governed and audited for authorized clinical and research use.
              </span>
            </div>

            <button
              type="button"
              onClick={scrollToTop}
              className="lp-back-to-top"
              aria-label="Scroll back to top"
            >
              <span>Back to Top</span>
              <RiArrowUpLine size={14} />
            </button>
          </div>
        </div>
      </footer>

      {/* ── Lightweight Institutional Reference Modal ─────────────────── */}
      {activeInfo && (
        <div
          className="lp-modal-backdrop"
          onClick={() => setActiveInfoKey(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lp-footer-modal-title"
            className="lp-modal-card relative w-full max-w-md rounded-xl border p-6 text-left shadow-[0_0_40px_rgba(3,8,23,0.9)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#35D6F2] block mb-1">
                  {activeInfo.category}
                </span>
                <h3 id="lp-footer-modal-title" className="text-lg font-bold text-[#F4F8FF]">
                  {activeInfo.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveInfoKey(null)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RiCloseLine size={18} />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-[#9EADC5] leading-relaxed mb-5">
              {activeInfo.body}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/10">
              <Link
                to="/register/apply"
                onClick={() => setActiveInfoKey(null)}
                className="lp-nav-signin"
                style={{ height: '34px', fontSize: '0.76rem', padding: '0.35rem 0.9rem' }}
              >
                Researcher Portal
              </Link>
              <button
                type="button"
                onClick={() => setActiveInfoKey(null)}
                className="lp-nav-signup cursor-pointer"
                style={{ height: '34px', fontSize: '0.76rem', padding: '0.35rem 1rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
