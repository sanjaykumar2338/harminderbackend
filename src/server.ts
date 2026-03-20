import { config } from './config';
import { createApp } from './app';
import { createAppContext } from './lib/app-context';

const context = createAppContext(config);
const app = createApp(context);

app.listen(config.port, () => {
  console.log(`ApplyMaster AI backend listening on http://localhost:${config.port}`);
});
