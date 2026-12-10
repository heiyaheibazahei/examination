import 'dotenv/config'
import { createApp } from './app.js'
import { createGlmGenerator } from './glm.js'

const port = Number(process.env.PORT || 3001)
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map(origin => origin.trim()).filter(Boolean)
const generator = createGlmGenerator(process.env.ZHIPU_API_KEY, process.env.GLM_MODEL)

createApp({ generator, allowedOrigins }).listen(port, '0.0.0.0', () => {
  console.log(`Follow-up API listening on port ${port}`)
})
