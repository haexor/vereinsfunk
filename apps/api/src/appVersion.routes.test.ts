import { expect, it } from 'vitest'
import { startApp } from './testSupport.js'

it('names the oldest supported app version without authentication', async () => {
  const app = await startApp()
  const response = await app.inject({ method: 'GET', url: '/v1/app-version' })
  expect(response.statusCode).toBe(200)
  expect(response.json()).toEqual({ minimumVersion: '1.0.0' })
})
