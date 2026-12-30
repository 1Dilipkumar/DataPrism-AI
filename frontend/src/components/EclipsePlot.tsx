
import createPlotlyComponent from 'react-plotly.js/factory'

import type { ComponentType } from 'react'
import type { PlotParams } from 'react-plotly.js'


// ==================================================
// DATAPRISM AI — LIGHTWEIGHT VISUALIZATION ENGINE
// ==================================================

import Plotly from 'plotly.js/lib/core'

import Scatter from 'plotly.js/lib/scatter'
import Bar from 'plotly.js/lib/bar'
import Pie from 'plotly.js/lib/pie'
import Heatmap from 'plotly.js/lib/heatmap'


// ==================================================
// REGISTER SUPPORTED CHARTS
// ==================================================

Plotly.register([
  Scatter,
  Bar,
  Pie,
  Heatmap,
])


// ==================================================
// SHARED REACT VISUALIZATION COMPONENT
// ==================================================

const EclipsePlot: ComponentType<PlotParams> =
  createPlotlyComponent(Plotly)

export default EclipsePlot
