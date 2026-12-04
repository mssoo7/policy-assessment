# Policy API

## Run with Docker

Needs Docker. Ports `3000` and `27017` must be free.

```bash
docker compose up -d --build
```

- API: http://localhost:3000
- Swagger: http://localhost:3000/api-docs

```bash
docker compose logs -f api      # logs
docker compose run --rm tests   # tests
docker compose down             # stop (add -v to delete data)
```

## Run without Docker

Needs Node.js 26+ and MongoDB.

```bash
npm install
cp .env.example .env   # set MONGO_URI
npm start              # or npm run dev
npm test
```

To also run the MongoDB tests, set `TEST_MONGO_URI` (e.g. `mongodb://127.0.0.1:27017/policy_test`) before `npm test`.

## Environment

See [.env.example](.env.example).

| Variable | Default | |
|---|---|---|
| `MONGO_URI` | required | MongoDB connection string |
| `PORT` | `3000` | |
| `CPU_LIMIT_PERCENT` | `70` | restart limit |
| `CPU_CHECK_INTERVAL_MS` | `2000` | |
| `CPU_BREACH_COUNT` | `3` | checks over the limit before restart |
| `SCHEDULER_INTERVAL_MS` | `5000` | |
| `RATE_LIMIT_PER_MINUTE` | `100` | requests per IP per minute |
| `UPLOAD_LIMIT_PER_MINUTE` | `5` | uploads per IP per minute |
| `SCHEDULE_LIMIT_PER_MINUTE` | `20` | new schedules per IP per minute |
| `TZ` | `Asia/Kolkata` | default time zone for schedules |
| `ENABLE_CPU_TEST` | `false` | enables `/api/debug/cpu-burn` |

## Try it

```bash
curl -F "file=@data-sheet.csv" localhost:3000/api/upload
curl "localhost:3000/api/policies/search?username=lura"
curl "localhost:3000/api/policies/aggregate"

curl -X POST localhost:3000/api/messages/schedule \
  -H "Content-Type: application/json" \
  -d '{"message":"Renewal reminder","day":"Monday","time":"09:30"}'

curl "localhost:3000/api/debug/cpu-burn?seconds=15"   # then check the pid in /api/health
```
