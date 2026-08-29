import { createFileRoute } from '@tanstack/react-router'
import { LoginOrSession } from '../features/auth/session'
import { useHealth } from '../features/system/health'

export const Route = createFileRoute('/')({
    component: function IndexRoute() {
        const health = useHealth()

        return (
            <main className="app-shell">
                <header className="app-header">
                    <div>
                        <p className="eyebrow">Family life planning</p>
                        <h1>Famplan</h1>
                    </div>
                    <span className="status-pill" data-status={health.isSuccess ? 'ready' : 'waiting'}>
                        <span className="status-dot" aria-hidden="true" />
                        {health.isSuccess ? 'Ready' : 'Connecting'}
                    </span>
                </header>

                <LoginOrSession />

                <section className="welcome-card" aria-labelledby="welcome-heading">
                    <p className="card-kicker">Your household, in sync</p>
                    <h2 id="welcome-heading">Make room for what matters.</h2>
                    <p>
                        Recipes, meals, groceries, inventory, and todos will live in one calm place for the whole family.
                    </p>
                </section>

                <section className="feature-grid" aria-label="Famplan areas">
                    <article className="feature-card feature-card--warm">
                        <span className="feature-icon" aria-hidden="true">🍲</span>
                        <h3>Meals</h3>
                        <p>Plan the week and keep favorite recipes close.</p>
                    </article>
                    <article className="feature-card feature-card--green">
                        <span className="feature-icon" aria-hidden="true">🛒</span>
                        <h3>Groceries</h3>
                        <p>Know what to buy and what is already at home.</p>
                    </article>
                    <article className="feature-card feature-card--blue">
                        <span className="feature-icon" aria-hidden="true">✓</span>
                        <h3>Todos</h3>
                        <p>Share the small jobs that keep life moving.</p>
                    </article>
                </section>

                <footer className="app-footer">
                    <span>Famplan MVP</span>
                    <span>{health.isError ? 'API unavailable' : 'Household tools are coming together'}</span>
                </footer>
            </main>
        )
    },
})
