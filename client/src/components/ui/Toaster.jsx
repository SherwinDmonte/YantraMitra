import { Toaster as HotToaster } from 'react-hot-toast';

/** Global toast container (mounted once in main.jsx). Use `toast` from lib/toast to show messages. */
export function Toaster() {
  return (
    <HotToaster
      position="top-center"
      gutter={10}
      toastOptions={{
        duration: 3500,
        className:
          '!rounded-lg !border !border-steel-200 !bg-surface !px-4 !py-3 !text-sm !text-steel-800 !shadow-lg',
      }}
    />
  );
}
