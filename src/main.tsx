import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './app/App';
import {registerOfflineShell} from './services/pwa/register';
import {isNativeRuntime} from './services/nativeAlarm/bridge';
import './app/styles.css';
if(!isNativeRuntime())registerOfflineShell();
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
