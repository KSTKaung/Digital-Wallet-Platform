import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { NavList } from './NavList';
import type { NavSection } from './navModel';

/**
 * The navigation below the `lg` breakpoint, on the modal Dialog: focus moves in on open and
 * returns to the menu button on close; Escape and the Close button close it, and so does
 * choosing an item. Its navigation is named "Mobile" so "Main" stays the sidebar's alone.
 */
export function MobileNavDrawer({
  open,
  onClose,
  sections,
}: {
  open: boolean;
  onClose: () => void;
  sections: readonly NavSection[];
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Menu"
      variant="drawer"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <NavList label="Mobile" sections={sections} onNavigate={onClose} />
    </Dialog>
  );
}
