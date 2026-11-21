declare module '*prototype/public/catalog.js' {
  export interface Report {
    id: string;
    title: string;
    source: string;
    cat: string;
    importance: string;
    record: string;
    body: string[];
  }
  export interface Filters {
    q?: string;
    importance?: string;
    from?: string;
    to?: string;
  }
  export function createReportCatalog(day: string): Report[];
  export function filterReportCatalog(catalog: Report[], filters: Filters): Report[];
}
