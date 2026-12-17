import { useEffect, useState } from 'react'
import { deleteUser, getUsers, type AdminUserRow } from './api'
import Button from './components/Button'
import Card from './components/Card'

type Props = {
  token: string
  currentUserId: number
}

export default function UserList({ token, currentUserId }: Props) {
  const [users, setUsers] = useState<AdminUserRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getUsers(token)
      .then(setUsers)
      .catch((err: Error) => setError(err.message))
  }, [token])

  async function handleDelete(user: AdminUserRow) {
    const warning = `Delete ${user.email}? Their ${user.service_count} service(s) and all their history will be deleted too.`
    if (!window.confirm(warning)) return
    try {
      await deleteUser(token, user.id)
      setUsers((current) => (current ?? []).filter((item) => item.id !== user.id))
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Something went wrong')
    }
  }

  if (error) return <p className="text-red-400">{error}</p>
  if (users === null) return <p className="text-slate-400">Loading users…</p>

  return (
    <Card>
      <h2 className="font-semibold">Users ({users.length})</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              <th className="pb-2 font-medium">Email</th>
              <th className="pb-2 font-medium">Role</th>
              <th className="pb-2 font-medium">Joined</th>
              <th className="pb-2 text-right font-medium">Services</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {users.map((user) => (
              <tr key={user.id}>
                <td className="py-2 pr-4">{user.email}</td>
                <td className="py-2 pr-4 text-slate-400">{user.role}</td>
                <td className="py-2 pr-4 text-slate-400">
                  {new Date(user.created_at).toLocaleDateString()}
                </td>
                <td className="py-2 pr-4 text-right">{user.service_count}</td>
                <td className="py-2 text-right">
                  {user.id !== currentUserId && (
                    <Button variant="danger" onClick={() => void handleDelete(user)}>
                      Delete
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
