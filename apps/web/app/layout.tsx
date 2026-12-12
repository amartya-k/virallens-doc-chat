import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'ViralLens — Your documents, in focus', description: 'Private document conversations with answers you can trace.' };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
