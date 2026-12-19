# SkillSwap — Peer-to-Peer Skill Exchange SPA (React + Vite)

**Team:** Khadija Waseem & Muhammad Sufyan · Web Engineering · Lahore Garrison University

## Architecture & Requirements Fulfilled
- **React + Vite SPA** with Bootstrap 5.3 + custom CSS Grid & Flexbox responsive layouts (`mobile`, `tablet`, `desktop`).
- **17 Routes via React Router (`BrowserRouter`)** with shared `<Navbar />`, `<Footer />`, and `<NotFoundPage />` (`*`).
- **14 Reusable React Components** (`AvatarBadge`, `StatusIndicator`, `StatCard`, `SegmentedFilter`, `ModalDialog`, `ToastStack`, `EmptyState`, `PartnerCard`, `SessionCard`, `ResourceCard`, `GoalItem`, `Navbar`, `Footer`, `CallOverlay`) with explicit props and keyed lists.
- **State Management:** `useState`, `useEffect`, **React Context API** (`SkillSwapContext`), `useRef` (`searchInputRef`, `chatEndRef`, `localVideoRef`, `closeBtnRef`), and **Custom Hooks** (`useDocumentTitle`, `useDebouncedValue`, `useAsyncFetch`, `useEscapeKey`).
- **REST JSON API Loading:** Uses `fetch('/data/skillswap-data.json')` with `async/await`, loading skeleton UI, and error/retry UI.
- **Controlled Forms with Validation:** Register, Login, Skill Management, Profile, Update Password, Resource Add, and Feedback & Support forms with inline error messages and `aria-invalid`.
- **Semantic HTML & Accessibility:** Skip-to-content link, `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<footer>`, explicit `<label htmlFor>`, descriptive `alt` text, keyboard Escape support, and WCAG AA contrast.
- **Testing Evidence & Lighthouse Report:** Available interactively at `/testing` and in `TESTING_REPORT.md`.

## Run Locally
```bash
npm install
npm run dev
```

## Production Build
```bash
npm run build
npm run preview
```

## Demo Accounts
- **Member:** `ali.raza@skillswap.pk` / `SkillSwap@2026`
- **Administrator:** `admin@skillswap.pk` / `Admin@2026`

## Deployment (Vercel / Netlify / GitHub Pages)
- **Vercel:** Pre-configured via `vercel.json`.
- **Netlify:** Pre-configured via `netlify.toml`.
- **GitHub Pages:** Pre-configured via `.github/workflows/deploy.yml` and `public/404.html`.
