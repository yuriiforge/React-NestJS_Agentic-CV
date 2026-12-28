import { Link } from 'react-router'
import { Card, Empty } from '../components/ui'

export function NotFoundPage() {
  return (
    <main className="page page-narrow">
      <Card>
        <Empty
          action={
            <Link className="btn" to="/">
              Go to positions
            </Link>
          }
        >
          This page doesn't exist.
        </Empty>
      </Card>
    </main>
  )
}
