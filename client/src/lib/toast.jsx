import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import hotToast from 'react-hot-toast';

/** App-wide toast helpers with consistent styling. */
export const toast = {
  success: (message) =>
    hotToast.success(message, { icon: <CircleCheck className="size-5 text-success-500" /> }),
  error: (message) =>
    hotToast.error(message, {
      icon: <CircleAlert className="size-5 text-danger-500" />,
      duration: 5000,
    }),
  info: (message) => hotToast(message, { icon: <Info className="size-5 text-info-500" /> }),
  dismiss: hotToast.dismiss,
};
