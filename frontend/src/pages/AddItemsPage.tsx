import { useState } from 'react'
import { backend } from '../backend'
import type { Item, PackList } from '../backend/types'
import { errorText, useData } from '../hooks'
import { CATEGORIES, groupByCategory } from '../lib'
import { goBack } from '../navigation'
import { notify } from '../notice'
import {
  Card,
  CategoryField,
  Dialog,
  draftOf,
  Empty,
  ErrorState,
  Field,
  Form,
  Loading,
  PageHeader,
  QuantityField,
  quantityOf,
} from '../ui'
import { whoOptions } from './ListPage'

const keyOf = (i: { name: string; category: string }) => `${i.category}/${i.name.toLocaleLowerCase('de')}`

/** Bringt Gegenstände aus dem eigenen Bestand nachträglich auf eine Packliste. */
export function AddItemsPage({ id }: { id: string }) {
  const { data: list, setData, error, reload } = useData(() => backend.getList(id), [id], true)
  const { data: catalog, error: catalogError } = useData(() => backend.getCatalog(), [])
  // Was beim Öffnen schon auf der Liste stand, wird nicht angeboten. Neu Angetipptes bleibt sichtbar.
  const [before, setBefore] = useState<Set<string>>()
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [failed, setFailed] = useState<string>()
  const back = `liste/${id}`

  if (list && !before) setBefore(new Set(list.items.map(keyOf)))
  if (!list || !catalog || !before)
    return (
      <>
        <PageHeader title="Hinzufügen" back={back} />
        {error || catalogError ? <ErrorState>{error ?? catalogError}</ErrorState> : <Loading />}
      </>
    )

  const onList = new Map(list.items.map((i) => [keyOf(i), i]))
  const query = search.trim().toLocaleLowerCase('de')
  const available = catalog.items.filter((i) => !before.has(keyOf(i)))
  const visible = available.filter((i) => i.name.toLocaleLowerCase('de').includes(query))

  /** Sofort anzeigen; die Nummer des neuen Eintrags kommt mit dem Neuladen. */
  async function toggle(item: Item) {
    const existing = onList.get(keyOf(item))
    const { name, category, quantity, perPerson } = item
    const added = { name, category, quantity, perPerson, personId: null }
    setFailed(undefined)
    setData(
      (l) =>
        l && {
          ...l,
          items: existing
            ? l.items.filter((i) => i !== existing)
            : [...l.items, { ...added, id: '', checked: false, checkedBy: [] }],
        },
    )
    try {
      await (existing ? backend.removeListItem(id, existing.id) : backend.addListItem(id, added))
    } catch (e) {
      setFailed(errorText(e))
    }
    void reload()
  }

  return (
    <>
      <PageHeader title="Hinzufügen" back={back}>
        <button className="button primary" onClick={() => goBack(back)}>
          Fertig
        </button>
      </PageHeader>
      {(failed || error) && <div className="banner warn" role="alert">{failed ?? error}</div>}
      <section className="card form">
        <Field label="In deinen Gegenständen suchen">
          <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        <div className="form-actions">
          <button className="button" onClick={() => setCreating(true)}>
            Neuer Gegenstand
          </button>
        </div>
      </section>
      {visible.length === 0 && (
        <Empty>
          {query
            ? `Nichts Passendes zu „${search.trim()}“, das noch fehlt. Über „Neuer Gegenstand“ kommt es dazu.`
            : 'Alle deine Gegenstände stehen schon auf der Liste.'}
        </Empty>
      )}
      <div className="columns">
        {groupByCategory(visible).map(([category, items]) => (
          <Card key={category} title={category} aside={<span className="tag">{items.length}</span>}>
            <ul className="list checks">
              {items.map((item) => {
                const entry = onList.get(keyOf(item))
                return (
                  <li key={item.id} className="check pick">
                    <label>
                      <input
                        type="checkbox"
                        checked={!!entry}
                        disabled={entry?.id === ''}
                        onChange={() => toggle(item)}
                      />
                      <span>{item.name}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </Card>
        ))}
      </div>
      {creating && <NewItem list={list} initialName={search.trim()} onClose={() => setCreating(false)} />}
    </>
  )
}

/** Etwas, das noch nicht im Bestand steht und nur auf diese Liste soll. */
function NewItem({ list, initialName, onClose }: { list: PackList; initialName: string; onClose(): void }) {
  const [name, setName] = useState(initialName)
  const [category, setCategory] = useState(CATEGORIES[0])
  const [who, setWho] = useState(0)
  const [quantity, setQuantity] = useState(() => draftOf(null))
  const options = whoOptions(list.members)
  return (
    <Dialog guard title="Neuer Gegenstand" onClose={onClose}>
      <Form
        submit="Hinzufügen"
        busyText="Fügt hinzu …"
        onSubmit={async () => {
          await backend.addListItem(list.id, {
            name: name.trim(),
            category: category.trim(),
            quantity: quantityOf(quantity),
            ...options[who][1],
          })
          onClose()
          notify(`„${name.trim()}“ hinzugefügt.`)
        }}
      >
        <Field label="Gegenstand" hint="Kommt nur auf diese Liste, nicht in deine Gegenstände.">
          <input
            className="input"
            autoFocus
            required
            pattern=".*\S.*"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <CategoryField value={category} known={list.items.map((i) => i.category)} onChange={setCategory} />
        <QuantityField value={quantity} onChange={setQuantity} />
        {list.members.length > 1 && (
          <Field label="Wer bringt es mit?">
            <select className="input" value={who} onChange={(e) => setWho(Number(e.target.value))}>
              {options.map(([name], n) => (
                <option key={n} value={n}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </Form>
    </Dialog>
  )
}
