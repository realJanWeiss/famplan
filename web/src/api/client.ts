export type User = {
    id: number
    username: string
    display_name: string
}

export type Household = {
    id: number
    name: string
    timezone: string
    member_id?: number
    role?: string
}

export type Membership = {
    id: number
    role: string
}

export type MeResponse = {
    user: User
    household: Household
    membership: Membership
}

export type LoginResponse = {
    token: string
    access_token: string
    token_type: string
    user: User
    household: Household
}

const tokenStorageKey = 'famplan.jwt'

export function storedToken(): string | null {
    return window.localStorage.getItem(tokenStorageKey)
}

export function storeToken(token: string) {
    window.localStorage.setItem(tokenStorageKey, token)
}

export function removeStoredToken() {
    window.localStorage.removeItem(tokenStorageKey)
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
    const headers = new Headers(init.headers)
    headers.set('Accept', 'application/json')
    if (init.body) {
        headers.set('Content-Type', 'application/json')
    }
    if (token) {
        headers.set('Authorization', `Bearer ${token}`)
    }
    const response = await fetch(`/api${path}`, { ...init, headers })
    if (!response.ok) {
        throw new Error(`Request failed with ${response.status}`)
    }
    return response.json() as Promise<T>
}

export function login(username: string, password: string) {
    return request<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
    })
}

export function currentUser(token: string) {
    return request<MeResponse>('/me', {}, token)
}
