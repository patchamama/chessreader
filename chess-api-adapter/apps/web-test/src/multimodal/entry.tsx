import { createRoot } from 'react-dom/client';
import { Lab } from './Lab';
import './lab.css';

const root = document.getElementById('multimodal-root');
if (!root) throw new Error('Missing multimodal root');
createRoot(root).render(<Lab />);
