/** Open the public handbook from disk without a server or network. */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chapterNumbers, handbookSuite } from '../handbook-suite';

const root = path.resolve(import.meta.dirname, '../../..');
const publicFile = path.join(root, 'frontend', 'public', 'handbook.html');
handbookSuite({ name: 'public handbook file', file: publicFile, url: pathToFileURL(publicFile).href, chapters: chapterNumbers([17]), publicEdition: true });

