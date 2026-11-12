function formatRate(r) {
    let text = r.name + ' (' + r.code + '): ' + r.rate.toFixed(4) + ' грн\nКурс Minfin на ' + r.date;
    if (r.stale) {
      text = text + "\n⚠ Немає зв'язку з Minfin: показано збережений курс, він може бути неактуальним.";
    }
    return text;
  }
  
  function formatPay(request, pay, rate) {
    let text =
      'Заявка №' + request.id + ': ' + formatPeriod(request) + ' (' + pay.days + ' дн)\n' +
      'Роль: ' + request.role + ', зарплата ' + pay.salaryUsd + ' USD/міс (≈ ' + pay.dailyUsd.toFixed(2) + ' USD/день)\n' +
      'Відпускні: ≈ ' + pay.totalUsd.toFixed(2) + ' USD';
    if (rate === null) {
      text = text + '\n ! Курс Minfin недоступний, суму в гривнях не розраховано.';
    } else {
      text = text + '\n≈ ' + (pay.totalUsd * rate.rate).toFixed(2) + ' грн (курс НБУ ' + rate.rate + ' на ' + rate.date + ')';
      if (rate.stale) {
        text = text + '\n ! Курс може бути неактуальним.';
      }
    }
    return text;
  }