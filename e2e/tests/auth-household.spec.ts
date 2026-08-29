import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

async function bearerRequest(request: APIRequestContext, path: string, token: string) {
    return request.get(path, {
        headers: { Authorization: `Bearer ${token}` },
    })
}

async function tokenFromPage(page: Page) {
    return page.evaluate(() => window.localStorage.getItem('famplan.jwt'))
}

test('Step 1 auth and household behavior works across REST, SPA, and MCP', async ({ page, request }) => {
    await page.goto('/')
    await expect(page).toHaveTitle('Famplan')
    await expect(page.getByRole('heading', { name: 'Sign in to your household.' })).toBeVisible()

    const invalidTokenResponse = await bearerRequest(request, '/api/me', 'not-a-valid-token')
    expect(invalidTokenResponse.status()).toBe(401)

    await page.getByLabel('Username').fill('jan')
    await page.getByLabel('Password').fill('jan-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Signed in as Jan')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Famplan Family' })).toBeVisible()
    const janToken = await tokenFromPage(page)
    expect(janToken).toBeTruthy()

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { name: 'Sign in to your household.' })).toBeVisible()

    await page.getByLabel('Username').fill('mathilda')
    await page.getByLabel('Password').fill('mathilda-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Signed in as Mathilda')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Mathilda household' })).toBeVisible()
    const mathildaToken = await tokenFromPage(page)
    expect(mathildaToken).toBeTruthy()

    const janMeResponse = await bearerRequest(request, '/api/me', janToken!)
    expect(janMeResponse.status()).toBe(200)
    const janMe = await janMeResponse.json()
    expect(janMe).toMatchObject({
        user: { username: 'jan' },
        household: { id: 1, name: 'Famplan Family' },
    })

    const mathildaMeResponse = await bearerRequest(request, '/api/me', mathildaToken!)
    expect(mathildaMeResponse.status()).toBe(200)
    const mathildaMe = await mathildaMeResponse.json()
    expect(mathildaMe).toMatchObject({
        user: { username: 'mathilda' },
        household: { id: 2, name: 'Mathilda household' },
    })

    const janMembersResponse = await bearerRequest(request, '/api/household/members', janToken!)
    expect(janMembersResponse.status()).toBe(200)
    const janMembers = await janMembersResponse.json()
    expect(janMembers.members.map((member: { Username: string }) => member.Username)).toEqual(['jan', 'lena'])

    const mathildaMembersResponse = await bearerRequest(request, '/api/household/members', mathildaToken!)
    expect(mathildaMembersResponse.status()).toBe(200)
    const mathildaMembers = await mathildaMembersResponse.json()
    expect(mathildaMembers.members.map((member: { Username: string }) => member.Username)).toEqual(['mathilda'])

    const mcpHeaders = {
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${janToken}`,
        'Content-Type': 'application/json',
    }
    const initializeResponse = await request.post('/mcp', {
        data: {
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: {
                protocolVersion: '2025-06-18',
                capabilities: {},
                clientInfo: { name: 'famplan-e2e', version: '1.0' },
            },
        },
        headers: mcpHeaders,
    })
    expect(initializeResponse.status()).toBe(200)
    const sessionId = initializeResponse.headers()['mcp-session-id']
    expect(sessionId).toBeTruthy()

    const initializedResponse = await request.post('/mcp', {
        data: { jsonrpc: '2.0', method: 'notifications/initialized', params: {} },
        headers: { ...mcpHeaders, 'Mcp-Session-Id': sessionId! },
    })
    expect(initializedResponse.status()).toBe(202)

    const unauthenticatedMcpResponse = await request.post('/mcp', {
        data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'me', arguments: {} } },
        headers: {
            Accept: 'application/json, text/event-stream',
            'Content-Type': 'application/json',
        },
    })
    expect(unauthenticatedMcpResponse.status()).toBe(401)

    const mcpResponse = await request.post('/mcp', {
        data: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'me', arguments: {} } },
        headers: {
            Accept: 'application/json, text/event-stream',
            Authorization: `Bearer ${janToken}`,
            'Content-Type': 'application/json',
            'Mcp-Session-Id': sessionId!,
        },
    })
    expect(mcpResponse.status()).toBe(200)
    const mcpMessage = await mcpResponse.json()
    expect(mcpMessage.error).toBeUndefined()
    expect(JSON.parse(mcpMessage.result.content[0].text)).toMatchObject({
        user: { username: 'jan' },
        household: { name: 'Famplan Family' },
    })
})
