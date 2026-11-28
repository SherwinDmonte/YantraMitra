import { createContext } from 'react';

// Kept separate from AuthProvider so React Fast Refresh works (one component per file).
export const AuthContext = createContext(null);
