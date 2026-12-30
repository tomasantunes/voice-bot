# Voice Bot

A private Express, Bootstrap 5, MySQL, and OpenAI Realtime API voice meeting app. It uses WebRTC for low-latency two-way audio, semantic voice activity detection for automatic turns and interruption, live transcripts, a selectable reply model, and MySQL persistence.

## Setup

1. Install Node.js 20+ and MySQL 8+.
2. Run `create-tables.sql` in MySQL. If you are upgrading an existing database, run the upgrade scripts it is missing, once each and in this order: `add-model-columns.sql`, `add-style-columns.sql`.
3. Fill in the included `.env` file with every secret and database setting. `.env.example` is a safe template you can keep in source control.
4. Run `npm install`.
5. Run `npm start`, then open `http://localhost:3000`.

The browser will request microphone permission when you start a meeting. In production, serve the app over HTTPS; browser microphone access requires a secure context except on localhost.

## Environment

- `OPENAI_API_KEY`: kept on the server and never sent to the browser.
- `ABLITERATION_API_KEY`: optional; an [abliteration.ai](https://abliteration.ai) key that enables the abliterated models. It stays on the server.
- `PMC_API_KEY`: sent only as the `Authorization` header when the server loads private PMC data.
- `APP_USERNAME` / `APP_PASSWORD`: single-user app login.
- `COOKIE_SECRET`: a random value of at least 32 characters.
- `MYSQL_*`: database connection settings.
- `OPENAI_REALTIME_MODEL`: model that hears you and reads replies aloud; defaults to `gpt-realtime`.
- `OPENAI_SEARCH_MODEL`: model used to synthesize web-search findings; defaults to `gpt-5.4-mini`.

## Models

Choose the model that writes replies in Settings:

- `gpt-6.3-astra` (OpenAI, default)
- `abliterated-model-large-flash` (abliteration.ai)
- `abliterated-model` (abliteration.ai)

These are text models, so each turn has three steps: the Realtime session transcribes your speech, the selected model writes the reply on the server, and the Realtime session reads that reply aloud. With an abliterated model, the conversation and any PMC results it looks up are sent to abliteration.ai. Audio, transcription, speech, and web search always use OpenAI.

## Writing style

Settings has eleven writing-style lists (language, regional variety, formality, period, field, personality, assistant gender, reader gender, generation, format, and complexity) and an intensity from 0 to 100. They are added to the selected model's instructions. The first option in each list leaves that aspect unchanged.

- Intensity controls how strongly the styles apply; 0 turns them off. The language and gender choices always apply in full.
- Regional varieties are limited to the chosen language. They also set the accent the reply is read in.
- Assistant gender (`genero`) sets whether the bot speaks of itself as a man or a woman. Reader gender (`genero_leitor`) sets how it addresses you. Both change the wording, not the sound: choose that with Voice.
- The options come from `src/writing-styles.json`. Restart the server after editing it.

## Notes

- Changing voice, mode, model, or writing style affects the next meeting.
- User turns are saved once transcription completes. Assistant turns are saved as the selected model wrote them.
- Conversation audio is transported directly through the WebRTC session; this app stores text transcripts, not audio recordings.
- The selected model automatically calls a server-side web-search tool for current, changing, niche, or explicitly requested online information.
- After an authenticated app load, the server refreshes and caches PMC data. Voice questions about PMC, tasks, calendars, events, reminders, or alerts use a private server-side lookup; the API key and full dataset are never sent to the browser. Matching records are sent to the selected model's provider.
