import { useEffect, useMemo, useState } from 'react'
import {
  collection,
  doc,
  limit as firestoreLimit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore'
import { db } from '../services/firebase'

export function useLiveCollection(
  collectionName,
  filters = [],
  ordering = null,
  enabled = true,
  maxItems = null,
) {
  const filtersKey = JSON.stringify(filters)
  const orderField = ordering?.field
  const orderDirection = ordering?.direction || 'asc'
  const queryRef = useMemo(() => {
    if (!db || !enabled) return null
    const constraints = JSON.parse(filtersKey).map(([field, operator, value]) =>
      where(field, operator, value),
    )
    if (orderField) constraints.push(orderBy(orderField, orderDirection))
    if (maxItems) constraints.push(firestoreLimit(maxItems))
    return query(collection(db, collectionName), ...constraints)
  }, [collectionName, enabled, filtersKey, maxItems, orderDirection, orderField])
  const [state, setState] = useState({ queryRef: null, items: [], loading: true, error: null })

  useEffect(() => {
    if (!queryRef) return undefined
    return onSnapshot(
      queryRef,
      (snapshot) => {
        setState({
          queryRef,
          items: snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() })),
          loading: false,
          error: null,
        })
      },
      (error) => {
        console.error(`Unable to load ${collectionName}:`, error)
        setState({ queryRef, items: [], loading: false, error })
      },
    )
  }, [collectionName, queryRef])

  if (!queryRef) return { items: [], loading: false, error: null }
  if (state.queryRef !== queryRef) return { items: [], loading: true, error: null }
  return state
}

export function useLiveDocument(collectionName, documentId, enabled = true) {
  const documentRef = useMemo(() => {
    if (!db || !enabled || !documentId) return null
    return doc(db, collectionName, documentId)
  }, [collectionName, documentId, enabled])
  const [state, setState] = useState({ documentRef: null, data: null, loading: true, error: null })

  useEffect(() => {
    if (!documentRef) return undefined
    return onSnapshot(
      documentRef,
      (snapshot) => {
        setState({
          documentRef,
          data: snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null,
          loading: false,
          error: null,
        })
      },
      (error) => {
        console.error(`Unable to load ${collectionName}/${documentId}:`, error)
        setState({ documentRef, data: null, loading: false, error })
      },
    )
  }, [collectionName, documentId, documentRef])

  if (!documentRef) return { data: null, loading: false, error: null }
  if (state.documentRef !== documentRef) return { data: null, loading: true, error: null }
  return state
}
