import { AnimatePresence, motion } from "motion/react";
import constructionSite from "../../assets/construction-sunset.webp";
import planningDesk from "../../assets/construction-planning.webp";

const panels = {
  "sign-in": {
    image: constructionSite,
    eyebrow: "Returning workspace",
    title: "Back on site.",
    description: "Pick up where you left off with your projects, materials and team.",
  },
  "sign-up": {
    image: planningDesk,
    eyebrow: "New account & careers",
    title: "Build with WASLA.",
    description: "Submit project requests or register as a verified material supplier.",
  },
};

function BrandingPanel({ mode }) {
  const { eyebrow, title, description } = panels[mode];
  return (
    <figure className="branding-panel" data-mode={mode}>
      <div className="branding-photo" aria-hidden="true">
        {Object.entries(panels).map(([name, { image }]) => (
          <img key={name} src={image} alt="" data-mode={name} data-active={name === mode} />
        ))}
      </div>
      <figcaption className="branding-caption">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode}
            className="branding-caption-inner"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, y: -8, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }}
          >
            <span className="branding-eyebrow">{eyebrow}</span>
            <h2>{title}</h2>
            <p>{description}</p>
          </motion.div>
        </AnimatePresence>
      </figcaption>
    </figure>
  );
}

export default BrandingPanel;
