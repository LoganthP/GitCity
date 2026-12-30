import { AnimatePresence, motion } from 'framer-motion';

interface PanelSlotProps {
  /** Which panel is showing; null closes the slot. */
  id: string | null;
  side: 'left' | 'right';
  children: React.ReactNode;
}

const isPhone = () => window.matchMedia('(max-width: 767px)').matches;

/** Slides one panel out before the next one springs in from the same edge. */
export function PanelSlot({ id, side, children }: PanelSlotProps) {
  // On phones the panels are fixed sheets, which a moving parent would carry off screen.
  const x = isPhone() ? 0 : side === 'left' ? -28 : 28;
  return (
    <AnimatePresence mode="wait" initial={false}>
      {id !== null && (
        <motion.div
          key={id}
          className="panel-slot"
          initial={{ opacity: 0, x, scale: x ? 0.97 : 1 }}
          animate={{ opacity: 1, x: 0, scale: 1, transition: { type: 'spring', stiffness: 360, damping: 30 } }}
          exit={{ opacity: 0, x: x * 0.7, transition: { duration: 0.13, ease: 'easeIn' } }}
          style={{ transformOrigin: side === 'left' ? '0% 20%' : '100% 20%' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
