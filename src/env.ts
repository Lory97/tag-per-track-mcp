// Loads .env before any other module reads process.env: import it first in the entry point.
// quiet: dotenv must never print to stdout, which carries the JSON-RPC stream.
import * as dotenv from 'dotenv';

dotenv.config({ quiet: true });
