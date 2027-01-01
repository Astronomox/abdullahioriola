# abdullahioriola.vercel.app

Source for my personal portfolio: [abdullahioriola.vercel.app](https://abdullahioriola.vercel.app).

I'm Abdullahi Oriola (Oriola Abdullahi Adeola), a full-stack developer and Data Science student at the University of Lagos. This site is where I keep my experience, selected projects, client work, skills, education and contact details in one place.

## Sections

- **Hero**: name, role, location and current availability for internships, remote and freelance work
- **About**: self-taught since July 2023, the sectors I build for (healthtech, fintech, HR tech, edtech, AI) and what I am working on now
- **Experience**: internships and roles with a short breakdown of what I owned in each
- **Selected projects**: products I have built and shipped, with links
- **Client work sample**: a site built for a paying client
- **Skills**: languages, frameworks, databases and tools
- **Education**: B.Sc. Data Science, University of Lagos, and certifications
- **Get in touch**: email and social links

## Features

- Dark theme built on CSS variables keyed to a `data-theme` attribute
- Smooth scrolling with Lenis
- Scroll reveal animations driven by `IntersectionObserver`
- A real-time WebGL Rubik's Cube in six black finishes: it scrambles as you scroll, solves itself by the contact section, and can be twisted by hand
- A dark light field behind the page that reacts to the cursor and takes the colour of each section and project
- Projects are a deck of cards: scroll, swipe, or use the buttons to deal the front card to the back
- Falls back to the `cube.mp4` loop without WebGL, and holds still for visitors who prefer reduced motion
- SEO setup: meta description, canonical URL, Open Graph and Twitter cards, and JSON-LD `Person` schema so search engines connect my different name orders
- Google Search Console verification file in the root
- Static files only, so it deploys anywhere

## Files

| File | Purpose |
|------|---------|
| `index.html` | The full site: markup, styles and scripts |
| `headshot.png` | Profile photo |
| `og-image.png` | Social share preview image |
| `cube.mp4` | Cube video, used only when WebGL is unavailable |
| `assets/fx.js`, `assets/fx.css` | Built WebGL bundle and its styles |
| `assets/solver.js` | Rubik's Cube solver (two-phase search), runs in a worker |
| `assets/site.css` | Nav and project deck styles |
| `assets/projects/` | Project screenshots, desktop and phone |
| `fx/` | Source for the WebGL layer (`cd fx && npm install && npm run build`) |
| `google994fe38755379abe.html` | Google Search Console verification |
| `Cool with cracks and all` | An alternate full version of the page (HTML without an extension), kept for reference |

## Run it locally

```bash
git clone https://github.com/Astronomox/abdullahioriola.git
cd abdullahioriola
npx serve .
```

## Deploy

Hosted on Vercel as a static site. Any push to `main` redeploys it.

## Contact

- Email: abdullahioriola02@gmail.com
- LinkedIn: [abdullahi-oriola](https://www.linkedin.com/in/abdullahi-oriola-63459b2a7)
- X: [@Astro2theworld](https://x.com/Astro2theworld)
- GitHub: [Astronomox](https://github.com/Astronomox)
