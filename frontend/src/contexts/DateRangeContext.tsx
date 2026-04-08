import React, { createContext, useContext, useState } from 'react';

export type DatePreset = 'today' | 'yesterday' | 'last_7d' | 'last_30d' | 'this_month';

interface DateRangeContextValue {
  datePreset: DatePreset;
  setDatePreset: (preset: DatePreset) => void;
}

const DateRangeContext = createContext<DateRangeContextValue>({
  datePreset: 'last_7d',
  setDatePreset: () => {},
});

export const useDateRange = () => useContext(DateRangeContext);

export const DateRangeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [datePreset, setDatePreset] = useState<DatePreset>('last_7d');

  return (
    <DateRangeContext.Provider value={{ datePreset, setDatePreset }}>
      {children}
    </DateRangeContext.Provider>
  );
};
