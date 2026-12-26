import "dotenv/config"
import app from "./app.js"
import {
  getParkTicketingSettings,
  getParkWeatherSettings,
} from "./lib/parkSettingsService.js"
import { startQueueBatchScheduler } from "./lib/workerQueueService.js"

const PORT = process.env.PORT || 4000

void getParkTicketingSettings().catch(() => undefined)
void getParkWeatherSettings().catch(() => undefined)
startQueueBatchScheduler()

app.listen(PORT, () => {
    console.log(`API running on http://localhost:${PORT}`)
})