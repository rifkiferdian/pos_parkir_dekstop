package parking

type Ticket struct {
	ID           string `json:"id"`
	Plate        string `json:"plate"`
	VehicleType  string `json:"vehicleType"`
	EnteredAt    string `json:"enteredAt"`
	ExitedAt     string `json:"exitedAt"`
	RateAmount   int64  `json:"rateAmount"`
	EntryCashier string `json:"entryCashier"`
	EntryShift   string `json:"entryShift"`
}

type Tariff struct {
	VehicleType string `json:"vehicleType"`
	Amount      int64  `json:"amount"`
}

type Payment struct {
	Ticket    Ticket `json:"ticket"`
	Total     int64  `json:"total"`
	Tendered  int64  `json:"tendered"`
	Change    int64  `json:"change"`
	PaidAt    string `json:"paidAt"`
	Cashier   string `json:"cashier"`
	Shift     string `json:"shift"`
	Method    string `json:"method"`
	Reference string `json:"reference"`
}
