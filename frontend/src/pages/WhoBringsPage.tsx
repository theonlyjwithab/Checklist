import { useState } from 'react'
import { backend } from '../backend'
import type { ListItem } from '../backend/types'
import { errorText, useData } from '../hooks'
import { countItems, groupByCategory } from '../lib'
import { goBack } from '../navigation'
import { Card, Empty, ErrorState, Loading, PageHeader } from '../ui'

/** Legt für eine Packliste fest, was jeder selbst mitbringt und was einer für alle einpackt. */
export function WhoBringsPage({ id }: { id: string }) {
  const { data: list, setData, error, reload } = useData(() => backend.getList(id), [id], true)
  const [failed, setFailed] = useState<string>()
  const back = `liste/${id}`

  if (!list)
    return (
      <>
        <PageHeader title="Wer bringt was mit?" back={back} />
        {error ? <ErrorState>{error}</ErrorState> : <Loading />}
      </>
    )

  /** Sofort anzeigen, bei einem Fehler den echten Stand neu laden. */
  async function mark(items: ListItem[], perPerson: boolean) {
    const ids = items.map((i) => i.id)
    setFailed(undefined)
    setData((l) => l && { ...l, items: l.items.map((i) => (ids.includes(i.id) ? { ...i, perPerson } : i)) })
    try {
      await backend.setPerPerson(id, ids, perPerson)
    } catch (e) {
      setFailed(errorText(e))
      void reload()
    }
  }

  return (
    <>
      <PageHeader title="Wer bringt was mit?" back={back}>
        <button className="button primary" onClick={() => goBack(back)}>
          Fertig
        </button>
      </PageHeader>
      {(failed || error) && <div className="banner warn" role="alert">{failed ?? error}</div>}
      <div className="muted">
        Tippe an, was jeder selbst mitbringt. Dort hakt jeder nur für sich ab. Alles andere packt einer für alle ein.
        Änderungen gelten sofort und für alle auf „{list.title}“.
      </div>
      {list.items.length === 0 && <Empty>Noch nichts auf der Liste.</Empty>}
      <div className="columns">
        {groupByCategory(list.items).map(([category, items]) => {
          const marked = items.filter((i) => i.perPerson).length
          const all = marked === items.length
          return (
            <Card
              key={category}
              title={category}
              aside={
                <span className="row-actions">
                  <span className="tag" aria-label={`${marked} von ${countItems(items.length)} bringt jeder selbst mit`}>
                    {marked} von {items.length}
                  </span>
                  <button
                    className="button small"
                    aria-label={`${category}: ${all ? 'keinen' : 'alle'} markieren`}
                    onClick={() => mark(items, !all)}
                  >
                    {all ? 'Keine' : 'Alle'}
                  </button>
                </span>
              }
            >
              <ul className="list checks">
                {items.map((item) => (
                  <li key={item.id} className="check pick">
                    <label>
                      <input
                        type="checkbox"
                        checked={item.perPerson}
                        onChange={() => mark([item], !item.perPerson)}
                      />
                      <span>{item.name}</span>
                      {item.perPerson && <small className="small muted">jeder selbst</small>}
                    </label>
                  </li>
                ))}
              </ul>
            </Card>
          )
        })}
      </div>
    </>
  )
}
