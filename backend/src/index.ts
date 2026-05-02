import { createApp } from "./app.js";
import { env } from "./config/env.js";

const app = createApp();

app.listen(env.PORT, () => {
  console.log(
    `turnkey rental agent backend listening on ${env.PUBLIC_BASE_URL} (port ${env.PORT})`
  );
});
