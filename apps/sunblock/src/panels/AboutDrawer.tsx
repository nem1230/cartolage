import { useEffect, useState } from 'react';
import type { PanelProps } from '@cartolage/skeleton';
import type { TractItem } from '../adapters/tract-item';
import { sunblockScoringModel } from '../scoring-model';
import { buildAboutRows, buildFactorRows } from './about-facts';

const MANIFEST_URL = '/data/manifest.json';

export function AboutDrawer(_props: PanelProps<TractItem>) {
  const [open, setOpen] = useState(false);
  const [manifest, setManifest] = useState<unknown>(null);
  const [requested, setRequested] = useState(false);

  useEffect(() => {
    if (!open || requested) return;
    setRequested(true);
    let cancelled = false;
    fetch(MANIFEST_URL)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((m: unknown) => {
        if (!cancelled) setManifest(m);
      })
      .catch(() => {
        if (!cancelled) setManifest(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, requested]);

  const rows = buildAboutRows(manifest);
  const factorRows = buildFactorRows(sunblockScoringModel.factors);

  return (
    <section aria-label="About the data" className="sb-about">
      <button type="button" aria-expanded={open} aria-controls="about-the-data" onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide sources and limitations' : 'Show sources and limitations'}
      </button>
      {open ? (
        <div id="about-the-data">
          <h3 className="cl-subheading">Sources and assumptions</h3>
          <dl>
            {rows.map((r) => (
              <div key={r.id}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>

          <h3 className="cl-subheading">Priority score factors</h3>
          <dl>
            {factorRows.map((r) => (
              <div key={r.id}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>

          <h3 className="cl-subheading">Limitations</h3>
          <ul>
            <li>
              The City of Phoenix Shade Study layers carry no stated open license. The canopy field is derived from
              Google Environmental Insights Explorer 2022. Margins of error like those in ACS data are not available
              for this data.
            </li>
            <li>
              Every priority, canopy-gap, and solar-opportunity figure shown is a modeled estimate, not a direct
              measurement.
            </li>
            <li>
              The field NEW_SFABVE is interpreted as the single-family residential share. The City of Phoenix does not
              document this field.
            </li>
            <li>The areas are the City of Phoenix's tract polygons and do not carry Census tract numbers.</li>
            <li>
              A tract with no data for a field shows as "No data" on that field's map layer and is left out of that
              factor in scoring. A tract gets "Not enough data" as its recommendation when its canopy or solar value is
              missing. The counts above show how many tracts have no value for each field.
            </li>
            <li>The solar figure is a relative 0-100 index, not an energy estimate.</li>
          </ul>

          <h3 className="cl-subheading">Using this with communities</h3>
          <p>
            Tree-planting and shade investment can raise nearby property values and contribute to displacement. Pairing
            investment with approaches such as community land trusts and renter protections is one way communities
            address this. Scores describe where the data shows opportunity. They do not explain why differences exist.
          </p>
        </div>
      ) : null}
    </section>
  );
}
