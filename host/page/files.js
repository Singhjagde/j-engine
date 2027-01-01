// Keeps the editor's files in the browser's storage (IndexedDB), one record for each file or folder.

const STORE = 'files'

const done = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

export class Files {
  /** Opens the storage. `trouble` is told when something could not be kept. */
  static async open (trouble) {
    const request = indexedDB.open('j-engine', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    const files = new Files()
    files.db = await done(request)
    files.trouble = trouble
    // A newer version of the page in another tab may want to change the storage.
    files.db.onversionchange = () => files.db.close()
    return files
  }

  /** Everything that is kept: `[path, { bytes, time }]`, and `[path, {}]` for a folder. */
  async all () {
    const store = this.db.transaction(STORE).objectStore(STORE)
    const [paths, records] = await Promise.all([done(store.getAllKeys()), done(store.getAll())])
    return paths.map((path, i) => [path, records[i]])
  }

  keepFile (path, bytes, time) { this.change(store => store.put({ bytes, time }, path)) }
  keepFolder (path) { this.change(store => store.put({}, path)) }
  forget (path) { this.change(store => store.delete(path)) }

  // Changes reach the storage in the order in which they were asked for.
  change (work) {
    try {
      const all = this.db.transaction(STORE, 'readwrite')
      all.onabort = () => this.trouble(all.error)
      work(all.objectStore(STORE))
    } catch (error) { this.trouble(error) }
  }
}
