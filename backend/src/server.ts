import dotenv from 'dotenv';
import path from 'path';
import { createGameServer } from './app';

dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });
const port = Number(process.env.BACKEND_PORT || process.env.PORT || 3000);
createGameServer().listen(port).then((p) => console.log(`Party Jeopardy backend on port ${p}`));
