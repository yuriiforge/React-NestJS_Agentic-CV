import { Link } from 'react-router'
import { usePositions } from '../api/hooks'
import { timeAgo } from '../format'
import { Card, Empty, ErrorAlert, Loading } from '../components/ui'

export function PositionsPage() {
  const positions = usePositions()

  return (
    <main className="page">
      <div className="page-header">
        <div>
          <h1>Positions</h1>
          <p className="meta">
            Open a position to screen its candidates with AI and decide who
            moves on.
          </p>
        </div>
        <Link to="/positions/new" className="btn btn-primary">
          New position
        </Link>
      </div>

      <Card flush>
        {positions.isPending ? (
          <Loading />
        ) : positions.error ? (
          <div className="card-body">
            <ErrorAlert error={positions.error} />
          </div>
        ) : positions.data.items.length === 0 ? (
          <Empty
            action={
              <Link to="/positions/new" className="btn btn-primary">
                Create the first position
              </Link>
            }
          >
            No positions yet.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Position</th>
                  <th>Must-have</th>
                  <th className="num">Min. years</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {positions.data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/positions/${p.id}`} className="cell-title">
                        {p.title}
                      </Link>
                      <div className="cell-sub">{p.location}</div>
                    </td>
                    <td>
                      <div className="tags">
                        {p.mustHave.slice(0, 4).map((r) => (
                          <span key={r} className="tag tag-must">
                            {r}
                          </span>
                        ))}
                        {p.mustHave.length > 4 && (
                          <span className="tag">+{p.mustHave.length - 4}</span>
                        )}
                      </div>
                    </td>
                    <td className="num">{p.minYearsExperience}</td>
                    <td>
                      <span
                        className={`badge ${p.status === 'open' ? 'badge-strong' : 'badge-neutral'}`}
                      >
                        {p.status === 'open' ? 'Open' : 'Closed'}
                      </span>
                    </td>
                    <td className="faint">{timeAgo(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </main>
  )
}
