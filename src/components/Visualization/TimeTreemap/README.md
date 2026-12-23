```tsx
import { TimeTreemap } from './TimeTreemap';

<TimeTreemap
    appData={[
        { name: 'B', value: 12 },
        { name: 'A', value: 60 },
    ]}
    boardData={[
        { name: 'B', value: 12 },
        { name: 'A', value: 60 },
        { name: 'C', value: 30 },
    ]}
    onBoardClick={console.log}
/>;
```
