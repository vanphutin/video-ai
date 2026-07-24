import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Layout } from './components/layout/Layout'
import { HomePage } from './pages/HomePage'
import { DrivePage } from './pages/DrivePage'
import { HistoryPage } from './pages/HistoryPage'
import { LearnPage } from './pages/LearnPage'
import { SettingsPage } from './pages/SettingsPage'
import { CourseStudyPage } from './pages/CourseStudyPage'
import { YouTubePage } from './pages/YouTubePage'
import './App.css'

function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/drive" element={<DrivePage />} />
          <Route path="/youtube" element={<YouTubePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/course" element={<CourseStudyPage />} />
          <Route path="/course/:folderId" element={<CourseStudyPage />} />
          <Route path="/learn/:jobId" element={<LearnPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}

export default App
