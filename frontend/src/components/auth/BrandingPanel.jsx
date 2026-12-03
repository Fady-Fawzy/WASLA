import { AnimatePresence, motion } from "motion/react";
import { EASE_IN, EASE_OUT } from "../../utils/motion";
import constructionSite from "../../assets/construction-sunset.webp";
import planningDesk from "../../assets/construction-planning.webp";

const panels = {
  "sign-in": {
    image: constructionSite,
    eyebrow: "Returning workspace",
    title: "Back on site.",
    description: "Pick up where you left off with your projects, materials and team.",
    tag: "Live projects · Field coordination",
  },
  "sign-up": {
    image: planningDesk,
    eyebrow: "New account & careers",
    title: "Build with WASLA.",
    description: "Submit project requests or register as a verified material supplier.",
    tag: "Verified clients · Suppliers · Field crew",
  },
};

const captionContainer = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.055, delayChildren: 0.04 },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.16, ease: EASE_IN },
  },
};

const captionLine = {
  hidden: { opacity: 0, y: 12 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.36, ease: EASE_OUT },
  },
};

function BrandingPanel({ mode }) {
  const { eyebrow, title, description, tag } = panels[mode];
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
            variants={captionContainer}
            initial="hidden"
            animate="show"
            exit="exit"
          >
            <motion.span className="branding-eyebrow" variants={captionLine}>{eyebrow}</motion.span>
            <motion.h2 variants={captionLine}>{title}</motion.h2>
            <motion.p variants={captionLine}>{description}</motion.p>
            <motion.div className="branding-meta-pill" variants={captionLine} aria-hidden="true">
              <span className="branding-meta-dot" />
              <span>{tag}</span>
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </figcaption>
    </figure>
  );
}

export default BrandingPanel;
