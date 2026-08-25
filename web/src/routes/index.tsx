import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
    component: function IndexRoute() {
        return (
            <div>
                <h1>Welcome to FamPlan</h1>
                <p>This is the home page of the FamPlan application.</p>
            </div>
        )
    },
})
