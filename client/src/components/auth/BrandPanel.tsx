import { motion, useReducedMotion } from "framer-motion";
import { BrandMark, BrandWordmark } from "@/components/brand/BrandMark";

export function BrandPanel() {
  const reduce = useReducedMotion();

  return (
    <aside className="auth-brand">
      <motion.div
        className="auth-brand-copy"
        initial={reduce ? false : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="auth-brand-logo">
          <BrandMark className="kvl-mark" />
          <BrandWordmark />
        </div>
        <h2>
          Learn. Ask.
          <br />
          <i>Level up.</i>
        </h2>
        <p className="kvl-lead">
          Your AI study buddy, with instant answers straight from your own course.
        </p>
      </motion.div>
    </aside>
  );
}
