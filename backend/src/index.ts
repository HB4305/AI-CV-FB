import { createApp } from "./app.js";

const app = createApp({});

app.listen(process.env.PORT ?? 3001);

export default app;
