import React from 'react';
import { aggregateLabel, chartPoints } from './block-model.mjs';

export function DashboardChart({ block, rows }) {
  const points = chartPoints(rows, block);
  const values = points.map((point) => point.value).filter(Number.isFinite);
  if (!values.length) return <p className="planning-empty">No numeric values.</p>;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const range = max - min || 1;
  const height = 166;
  const step = 76;
  const width = Math.max(300, points.length * step + 24);
  const y = (value) => 12 + ((max - value) / range) * height;
  const x = (index) => 38 + index * step;
  const line = points
    .map((point, index) => {
      if (!Number.isFinite(point.value)) return '';
      const previous = points[index - 1];
      return (
        (previous && Number.isFinite(previous.value) ? 'L' : 'M') + x(index) + ' ' + y(point.value)
      );
    })
    .join(' ');
  return (
    <>
      <div className="dashboard-chart-scroll">
        <svg width={width} height="216" role="img" aria-label={block.title + ' chart'}>
          <line x1="8" x2={width - 8} y1={y(0)} y2={y(0)} className="dashboard-chart-axis" />
          {block.chart_type === 'line' && <path d={line} className="dashboard-chart-line" />}
          {points.map((point, index) => (
            <g key={point.label}>
              {Number.isFinite(point.value) &&
                (block.chart_type === 'line' ? (
                  <circle cx={x(index)} cy={y(point.value)} r="3" className="dashboard-chart-mark">
                    <title>
                      {point.label}: {aggregateLabel(point.value, block)}
                    </title>
                  </circle>
                ) : (
                  <rect
                    x={x(index) - 17}
                    y={Math.min(y(0), y(point.value))}
                    width="34"
                    height={Math.max(1, Math.abs(y(0) - y(point.value)))}
                    rx="3"
                    className="dashboard-chart-mark"
                  >
                    <title>
                      {point.label}: {aggregateLabel(point.value, block)}
                    </title>
                  </rect>
                ))}
              <text x={x(index)} y="202" textAnchor="middle" className="dashboard-chart-label">
                {point.label.length > 10 ? point.label.slice(0, 9) + '…' : point.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <details className="dashboard-chart-data">
        <summary>Chart data ({points.length})</summary>
        <dl>
          {points.map((point) => (
            <div key={point.label}>
              <dt>{point.label}</dt>
              <dd>{aggregateLabel(point.value, block)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}
