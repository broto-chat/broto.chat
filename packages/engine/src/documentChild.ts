import { runDocumentReader } from './documentProcess'

await runDocumentReader(process.argv[2] ?? '')
