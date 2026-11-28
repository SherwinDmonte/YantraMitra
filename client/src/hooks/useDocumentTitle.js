import { useEffect } from 'react';

import { APP_NAME } from '../lib/constants';

/** Set the browser tab title: "<title> | YantraMitra". */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title
      ? `${title} | ${APP_NAME}`
      : `${APP_NAME} | Your Intelligent Industrial Companion`;
  }, [title]);
}
